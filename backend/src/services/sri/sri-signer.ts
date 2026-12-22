import forge from "node-forge";
import { signInvoiceXml } from "ec-sri-invoice-signer";

export interface SignResult {
  success: boolean;
  xmlSigned?: string;
  xmlSignedBase64?: string;
  error?: string;
}

/**
 * Wrapper para firmar documentos XML de manera nativa en Node.js
 * utilizando el certificado digital PKCS#12 (.p12) guardado en formato Base64.
 */
export function signDocument(
  xmlUnsigned: string,
  p12Base64: string,
  p12Password: string
): SignResult {
  try {
    // 1. Decodificar el certificado .p12 desde Base64 a Buffer
    // Si viene con prefijo data:..., limpiarlo
    const cleanBase64 = p12Base64.replace(/^data:.*?;base64,/, "");
    const p12Buffer = Buffer.from(cleanBase64, "base64");

    if (p12Buffer.length === 0) {
      return {
        success: false,
        error: "El certificado .p12 decodificado está vacío. Verifica que el archivo sea válido.",
      };
    }

    // 2. Realizar la firma digital XAdES-BES nativa
    const xmlSigned = signInvoiceXml(xmlUnsigned, p12Buffer, {
      pkcs12Password: p12Password,
    });

    if (!xmlSigned) {
      return {
        success: false,
        error: "La librería de firma devolvió un documento vacío sin arrojar error.",
      };
    }

    // 3. Generar la versión Base64 del XML firmado (necesaria para el Web Service de Recepción)
    const xmlSignedBase64 = Buffer.from(xmlSigned, "utf-8").toString("base64");

    return {
      success: true,
      xmlSigned,
      xmlSignedBase64,
    };
  } catch (error: any) {
    console.error("Error en signDocument:", error);
    return {
      success: false,
      error: `Fallo al firmar el XML con el certificado .p12: ${error.message || error}`,
    };
  }
}

export class SignatureError extends Error {}

/**
 * Checks a .p12 before saving it and returns it with only the signing key and its own certificate.
 * Many files also carry the certificates of the issuing entity, and the signing library takes the first one it finds.
 */
export function readSignature(p12Base64: string, password: string): { p12Base64: string; expiresAt: Date } {
  let p12: forge.pkcs12.Pkcs12Pfx;
  let asn1: forge.asn1.Asn1;
  try {
    asn1 = forge.asn1.fromDer(forge.util.decode64(p12Base64.replace(/^data:.*?;base64,/, "")));
  } catch {
    throw new SignatureError("El archivo no es una firma electrónica .p12 válida.");
  }
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, password);
  } catch {
    throw new SignatureError("La clave no abre la firma. Revisa que sea la clave del archivo .p12.");
  }

  const { pkcs8ShroudedKeyBag, keyBag, certBag } = forge.pki.oids;
  const bags = (type: string) => p12.getBags({ bagType: type })[type] ?? [];
  const keys = [...bags(pkcs8ShroudedKeyBag), ...bags(keyBag)].flatMap((bag) => (bag.key ? [bag.key as forge.pki.rsa.PrivateKey] : []));
  const certificates = bags(certBag).flatMap((bag) => (bag.cert ? [bag.cert] : []));
  const pairs = keys.flatMap((key) =>
    certificates
      .filter((cert) => (cert.publicKey as forge.pki.rsa.PublicKey).n?.equals(key.n))
      .map((cert) => ({ key, cert, usage: cert.getExtension("keyUsage") as { digitalSignature?: boolean; nonRepudiation?: boolean } | null }))
  );
  // Some entities put two keys in the file, one of them only to encrypt
  const pair = pairs.find(({ usage }) => usage?.nonRepudiation) ?? pairs.find(({ usage }) => usage?.digitalSignature) ?? pairs[0];
  if (!pair) throw new SignatureError("El archivo no trae una firma que se pueda usar.");

  const { notBefore, notAfter } = pair.cert.validity;
  if (notAfter <= new Date()) throw new SignatureError("La firma electrónica está vencida.");
  if (notBefore > new Date()) throw new SignatureError("La firma electrónica todavía no está vigente.");

  const clean = forge.pkcs12.toPkcs12Asn1(pair.key, [pair.cert], password, { algorithm: "3des" });
  return { p12Base64: forge.util.encode64(forge.asn1.toDer(clean).getBytes()), expiresAt: notAfter };
}

export async function signXml(
  xmlUnsigned: string,
  p12Base64: string,
  p12Password: string
): Promise<string> {
  const result = signDocument(xmlUnsigned, p12Base64, p12Password);
  if (!result.success || !result.xmlSigned) {
    throw new Error(result.error || "Firma fallida");
  }
  return result.xmlSigned;
}
