import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Mail, User as UserIcon } from "lucide-react";
import { AuthShell } from "../components/auth/AuthShell";
import { Field } from "../components/auth/AuthField";
import { apiRequest } from "../utils/api";

// Step 1 of the recovery: ask for the link
export const ForgotPassword: React.FC = () => {
  const navigate = useNavigate();
  const typed = (useLocation().state as { account?: string } | null)?.account;
  const [account, setAccount] = useState(typed || "");
  const [sentMinutes, setSentMinutes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [sentMinutes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!account.trim()) {
      setError("Escribe tu correo o tu cédula.");
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ account: account.trim() }),
      });
      setSentMinutes(res.minutes);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell backLabel="Volver" onBack={() => (sentMinutes ? setSentMinutes(null) : navigate("/login"))}>
      {sentMinutes ? (
        <div className="au-done" role="status">
          <span className="au-done-icon is-mail">
            <Mail size={28} />
          </span>
          <h1>Revisa tu correo</h1>
          <p>
            Si <strong>{account.trim()}</strong> tiene una cuenta activa con correo, te llegará un enlace para elegir una
            contraseña nueva. Vence en {sentMinutes} minutos.
          </p>
          <ul className="au-tips">
            <li>Mira también en la carpeta de spam o correo no deseado.</li>
            <li>¿Trabajas en un restaurante? El dueño puede ponerte una contraseña nueva en Ajustes, Personal.</li>
          </ul>
          <button type="button" className="au-btn au-btn-ghost" onClick={() => navigate("/login")}>
            Volver a iniciar sesión
          </button>
          <p className="au-switch">
            ¿No te llega?{" "}
            <button type="button" onClick={() => setSentMinutes(null)}>
              Pedir otro enlace
            </button>
          </p>
        </div>
      ) : (
        <>
          <div className="au-head">
            <h1>¿Olvidaste tu contraseña?</h1>
            <p>Escribe tu correo, tu cédula o tu usuario y te enviamos un enlace para elegir una nueva.</p>
          </div>
          {error && (
            <p className="au-error" role="alert">
              {error}
            </p>
          )}
          <form className="au-step" onSubmit={handleSubmit} noValidate>
            <Field label="Correo, cédula o usuario" icon={UserIcon}>
              <input
                className="au-input"
                placeholder="tucorreo@ejemplo.com"
                autoComplete="username"
                autoCapitalize="none"
                maxLength={191}
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              />
            </Field>
            <button type="submit" className="au-btn au-btn-primary" disabled={loading}>
              {loading ? "Enviando..." : "Enviarme el enlace"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
          <p className="au-switch">
            ¿Ya no usas ese correo? <Link to="/support">Escríbenos</Link>
          </p>
        </>
      )}
    </AuthShell>
  );
};
