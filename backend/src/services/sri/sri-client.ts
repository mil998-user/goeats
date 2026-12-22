import { XMLParser } from "fast-xml-parser";

// Endpoints del SRI (Servicio de Rentas Internas - Ecuador)
const ENDPOINTS = {
  pruebas: {
    recepcion: "https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline",
    autorizacion: "https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline",
  },
  produccion: {
    recepcion: "https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline",
    autorizacion: "https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline",
  },
};

// A slow SRI must not keep an invoice reserved forever
const TIMEOUT_MS = 20 * 1000;

// Real invoices need the permission of the server, besides the choice of the owner
export const productionAllowed = () => process.env.SRI_PRODUCTION_ENABLED === "true";

// Fake SRI for the automated tests: only on this computer and never for real invoices
function getTestUrl() {
  const url = process.env.SRI_TEST_URL;
  if (!url || process.env.NODE_ENV === "production") return null;
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("SRI_TEST_URL must be on this computer.");
  return url.replace(/\/$/, "");
}

export interface SriMensaje {
  identificador: string;
  mensaje: string;
  informacionAdicional?: string;
  tipo: string;
}

export interface RecepcionResult {
  estado: "RECIBIDA" | "DEVUELTA" | "ERROR";
  mensajes: SriMensaje[];
  rawResponse?: string;
}

export interface AutorizacionResult {
  estado: "AUTORIZADO" | "NO AUTORIZADO" | "EN PROCESO" | "ERROR";
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  comprobanteXml?: string;
  mensajes: SriMensaje[];
  rawResponse?: string;
}

/**
 * Módulo cliente SOAP para interactuar con los Web Services del SRI de Ecuador de manera nativa sin dependencias pesadas.
 */
export class SriClient {
  private parser: XMLParser;

  constructor() {
    this.parser = new XMLParser({
      ignoreAttributes: false,
      trimValues: true,
      parseTagValue: false, // Mantener valores como strings para no truncar claves de acceso o secuencias
      removeNSPrefix: true, // Remover prefijos de namespaces (ej: "soapenv:", "ec:") para facilitar el acceso
    });
  }

  /**
   * Obtiene las URLs correspondientes según el ambiente seleccionado
   */
  private getEndpoints(ambiente: number) {
    if (ambiente === 2) {
      if (!productionAllowed()) throw new Error("Las facturas reales no están habilitadas en el servidor.");
      return ENDPOINTS.produccion;
    }
    const testUrl = getTestUrl();
    if (testUrl) {
      return { recepcion: `${testUrl}/RecepcionComprobantesOffline`, autorizacion: `${testUrl}/AutorizacionComprobantesOffline` };
    }
    return ENDPOINTS.pruebas;
  }

  /**
   * Envía una factura firmada codificada en Base64 al servicio de Recepción del SRI
   */
  async validarComprobante(xmlSignedBase64: string, ambiente: number): Promise<RecepcionResult> {
    const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">
   <soapenv:Header/>
   <soapenv:Body>
      <ec:validarComprobante>
         <xml>${xmlSignedBase64}</xml>
      </ec:validarComprobante>
   </soapenv:Body>
</soapenv:Envelope>`;

    try {
      const response = await fetch(this.getEndpoints(ambiente).recepcion, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml;charset=utf-8",
        },
        body: soapEnvelope,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
      }

      const text = await response.text();
      return this.parseRecepcionResponse(text);
    } catch (error: any) {
      console.warn("[SRI] Request failed:", error?.cause?.code || error?.message);
      return {
        estado: "ERROR",
        mensajes: [{
          identificador: "ERR_SOAP_CLIENT",
          mensaje: "No hay conexión con el SRI.",
          tipo: "ERROR",
        }],
      };
    }
  }

  /**
   * Consulta el estado de autorización de un comprobante mediante su clave de acceso
   */
  async autorizacionComprobante(claveAcceso: string, ambiente: number): Promise<AutorizacionResult> {
    const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
   <soapenv:Header/>
   <soapenv:Body>
      <ec:autorizacionComprobante>
         <claveAccesoComprobante>${claveAcceso}</claveAccesoComprobante>
      </ec:autorizacionComprobante>
   </soapenv:Body>
</soapenv:Envelope>`;

    try {
      const response = await fetch(this.getEndpoints(ambiente).autorizacion, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml;charset=utf-8",
        },
        body: soapEnvelope,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
      }

      const text = await response.text();
      return this.parseAutorizacionResponse(text);
    } catch (error: any) {
      console.warn("[SRI] Request failed:", error?.cause?.code || error?.message);
      return {
        estado: "ERROR",
        mensajes: [{
          identificador: "ERR_SOAP_CLIENT",
          mensaje: "No hay conexión con el SRI.",
          tipo: "ERROR",
        }],
      };
    }
  }

  /**
   * Parsea la respuesta XML de Recepción del SRI
   */
  private parseRecepcionResponse(xmlText: string): RecepcionResult {
    const jsonObj = this.parser.parse(xmlText);
    
    // Navegar de manera segura por la respuesta SOAP parseada sin prefijos
    const body = jsonObj?.Envelope?.Body;
    const response = body?.validarComprobanteResponse?.RespuestaRecepcionComprobante;

    if (!response) {
      return {
        estado: "ERROR",
        mensajes: [{
          identificador: "ERR_PARSE_RECEPTION",
          mensaje: "La estructura de la respuesta de Recepción del SRI no es válida o está vacía.",
          tipo: "ERROR",
        }],
        rawResponse: xmlText,
      };
    }

    const estado = response.estado as "RECIBIDA" | "DEVUELTA";
    const mensajesList: SriMensaje[] = [];

    // Extraer mensajes de error/advertencia si los hay
    const comprobantes = response.comprobantes;
    if (comprobantes && comprobantes.comprobante) {
      // Puede venir como objeto único o como array
      const compArray = Array.isArray(comprobantes.comprobante)
        ? comprobantes.comprobante
        : [comprobantes.comprobante];

      for (const comp of compArray) {
        const mensajes = comp.mensajes;
        if (mensajes && mensajes.mensaje) {
          const msgArray = Array.isArray(mensajes.mensaje)
            ? mensajes.mensaje
            : [mensajes.mensaje];

          for (const m of msgArray) {
            mensajesList.push({
              identificador: m.identificador || "",
              mensaje: m.mensaje || "",
              informacionAdicional: m.informacionAdicional || undefined,
              tipo: m.tipo || "ERROR",
            });
          }
        }
      }
    }

    return {
      estado,
      mensajes: mensajesList,
      rawResponse: xmlText,
    };
  }

  /**
   * Parsea la respuesta XML de Autorización del SRI
   */
  private parseAutorizacionResponse(xmlText: string): AutorizacionResult {
    const jsonObj = this.parser.parse(xmlText);
    
    const body = jsonObj?.Envelope?.Body;
    const response = body?.autorizacionComprobanteResponse?.RespuestaAutorizacionComprobante;

    if (!response) {
      return {
        estado: "ERROR",
        mensajes: [{
          identificador: "ERR_PARSE_AUTHORIZATION",
          mensaje: "La estructura de la respuesta de Autorización del SRI no es válida o está vacía.",
          tipo: "ERROR",
        }],
        rawResponse: xmlText,
      };
    }

    const autorizaciones = response.autorizaciones;
    if (!autorizaciones || !autorizaciones.autorizacion) {
      return {
        // Received but without an answer yet: it is asked again later, never taken as rejected
        estado: "EN PROCESO",
        mensajes: [],
        rawResponse: xmlText,
      };
    }

    // Puede venir como objeto único o como array (si se consulta por lote, aunque aquí consultamos unitario)
    const aut = Array.isArray(autorizaciones.autorizacion)
      ? autorizaciones.autorizacion[0]
      : autorizaciones.autorizacion;

    const estado = aut.estado as "AUTORIZADO" | "NO AUTORIZADO" | "EN PROCESO";
    const numeroAutorizacion = aut.numeroAutorizacion;
    const fechaAutorizacion = aut.fechaAutorizacion;
    const comprobanteXml = aut.comprobante;

    const mensajesList: SriMensaje[] = [];
    const mensajes = aut.mensajes;
    if (mensajes && mensajes.mensaje) {
      const msgArray = Array.isArray(mensajes.mensaje)
        ? mensajes.mensaje
        : [mensajes.mensaje];

      for (const m of msgArray) {
        mensajesList.push({
          identificador: m.identificador || "",
          mensaje: m.mensaje || "",
          informacionAdicional: m.informacionAdicional || undefined,
          tipo: m.tipo || "ERROR",
        });
      }
    }

    return {
      estado,
      numeroAutorizacion,
      fechaAutorizacion,
      comprobanteXml,
      mensajes: mensajesList,
      rawResponse: xmlText,
    };
  }
}
