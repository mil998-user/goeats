import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import "../styles/legal.css";

// Politica de privacidad publica. Google y Facebook piden este enlace para permitir el ingreso con sus cuentas
export const Privacy: React.FC = () => {
  const navigate = useNavigate();
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate("/"));

  return (
    <div className="lg">
      <header className="lg-top">
        <button type="button" className="lg-back" onClick={goBack}>
          <ArrowLeft size={18} aria-hidden="true" /> Volver
        </button>
        <Link to="/" className="lg-logo">GOEATS</Link>
      </header>

      <main className="lg-doc">
        <p className="lg-kicker">Última actualización: 24 de diciembre de 2026</p>
        <h1>Política de privacidad</h1>
        <p className="lg-lead">
          GoEats es una app de pedidos de comida. Aquí explicamos qué datos guardamos, para qué los usamos
          y cómo puedes pedir que los borremos. Tratamos tus datos según la Ley Orgánica de Protección de Datos Personales del Ecuador.
        </p>

        <section>
          <h2>Qué datos guardamos</h2>
          <ul>
            <li><strong>Tu cuenta:</strong> nombre, usuario, correo, teléfono, cédula o pasaporte (para que cada persona tenga una sola cuenta), RUC si lo agregas y contraseña (guardada cifrada, nadie puede leerla).</li>
            <li><strong>Tu fecha de nacimiento:</strong> solo si la escribes. Sirve para el regalo de cumpleaños de los restaurantes que lo dan. La puedes borrar en tu perfil.</li>
            <li><strong>Tus entregas:</strong> dirección, referencias y la ubicación en el mapa que eliges para recibir el pedido.</li>
            <li><strong>Tus pedidos:</strong> lo que pides, el total, la forma de pago y, si pagas por transferencia, la foto del comprobante.</li>
            <li><strong>Repartidores:</strong> vehículo, placa y la ubicación mientras tienen GoEats abierto. Con un pedido en curso, también con la pantalla apagada; se deja de compartir al entregar.</li>
            <li><strong>Tus aparatos:</strong> en qué navegadores y teléfonos está abierta tu cuenta y, si activas los avisos, la dirección que usa tu aparato para recibirlos. Los ves y los cierras en Avisos y aparatos.</li>
            <li><strong>Google o Facebook:</strong> si entras con ellos, solo recibimos tu nombre, correo y foto de perfil. No vemos tu contraseña ni publicamos nada en tu nombre.</li>
          </ul>
        </section>

        <section>
          <h2>Para qué los usamos</h2>
          <ul>
            <li>Crear tu cuenta y dejarte entrar.</li>
            <li>Preparar, cobrar y entregar tus pedidos, y avisarte cómo van.</li>
            <li>Mostrarte en el mapa dónde va el repartidor que lleva tu pedido.</li>
            <li>Atender tus reclamos en Ayuda y soporte.</li>
          </ul>
          <p>No vendemos tus datos ni los usamos para publicidad de otras empresas.</p>
        </section>

        <section>
          <h2>Con quién se comparten</h2>
          <ul>
            <li><strong>El restaurante</strong> ve tu nombre, tu pedido y, si es a domicilio, tu dirección y teléfono.</li>
            <li><strong>El repartidor</strong> ve tu nombre, dirección, referencias y teléfono solo mientras lleva tu pedido.</li>
            <li><strong>Servicios de mapas abiertos</strong> (OpenFreeMap, OpenStreetMap, Photon y OSRM) reciben la zona que miras, la calle que buscas y los puntos de la ruta para mostrarte el mapa. No les enviamos tu nombre, tu teléfono ni tu pedido.</li>
            <li><strong>Servicios que usamos para funcionar:</strong> el servidor y la base de datos donde se guarda la información, Google o Facebook si entras con ellos, y Firebase, de Google, para entregar los avisos si los activas. Los avisos no llevan tu dirección, tu teléfono ni tu código de entrega.</li>
          </ul>
        </section>

        <section>
          <h2>Cuánto tiempo los guardamos</h2>
          <p>
            Mientras tu cuenta esté activa. Los registros de ventas y pagos pueden guardarse más tiempo cuando la ley lo exige
            (por ejemplo, para la contabilidad del restaurante).
          </p>
        </section>

        <section id="eliminar-datos">
          <h2>Cómo borrar tu cuenta y tus datos</h2>
          <ul>
            <li>
              <strong>Desde la app:</strong> entra a tu perfil y usa <em>Eliminar cuenta</em>. Se borran tus datos personales y
              ya no podrás entrar con esa cuenta.
            </li>
            <li>
              <strong>Si entraste con Facebook o Google</strong> y no puedes acceder, escríbenos desde{" "}
              <Link to="/support">Ayuda y soporte</Link> con el correo de tu cuenta y la borramos.
            </li>
          </ul>
          <p>Cualquier cuenta se puede borrar en <Link to="/eliminar-cuenta">Eliminar tu cuenta</Link>. Ahí dice qué se borra y qué se conserva.</p>
          <p>También puedes pedirnos ver, corregir o dejar de usar tus datos por el mismo medio.</p>
        </section>

        <section>
          <h2>Seguridad</h2>
          <p>
            La conexión va cifrada (https), las contraseñas se guardan cifradas y cada persona solo ve lo que necesita
            según su rol: cliente, restaurante, repartidor o administración.
          </p>
        </section>

        <section>
          <h2>Cambios y contacto</h2>
          <p>
            Si cambiamos esta política, actualizaremos la fecha de arriba. Para cualquier duda, escríbenos desde{" "}
            <Link to="/support">Ayuda y soporte</Link>.
          </p>
        </section>
      </main>
    </div>
  );
};
