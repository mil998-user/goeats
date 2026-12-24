import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { AuthShell } from "../components/auth/AuthShell";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/api";
import { errorText } from "../utils/useLoad";

const WORD = "ELIMINAR";

// Public, because the stores ask for a page where anyone can close the account without the app
export const DeleteAccount: React.FC = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setProblem("");
    if (word.trim().toUpperCase() !== WORD) return setProblem(`Escribe la palabra ${WORD} para confirmar.`);
    setBusy(true);
    try {
      await apiRequest("/auth/account", { method: "DELETE" });
      setDone(true);
      logout();
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell backLabel="Inicio" onBack={() => navigate("/")}>
        <div className="au-done" role="status">
          <span className="au-done-icon"><Check size={28} aria-hidden="true" /></span>
          <h1>Tu cuenta se eliminó</h1>
          <p>Se cerró en todos tus aparatos. Puedes crear otra cuando quieras.</p>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell backLabel="Volver" onBack={() => navigate(isAuthenticated ? "/aparatos" : "/")}>
      <h1>Eliminar tu cuenta</h1>
      <p>Se hace al momento y no se puede deshacer.</p>
      <h2 className="del-title">Qué se borra</h2>
      <ul className="del-list">
        <li>Tu nombre, usuario, correo, teléfono, cédula o pasaporte y contraseña.</li>
        <li>Tus direcciones, tus gustos y los aparatos donde entraste.</li>
        <li>Tu GoEats Plus, si todavía te quedan días.</li>
      </ul>
      <h2 className="del-title">Qué se conserva</h2>
      <ul className="del-list">
        <li>Los pedidos y los cobros, sin tu nombre ni tu dirección, para la contabilidad.</li>
        <li>Las facturas ya emitidas, porque la ley obliga a guardarlas.</li>
      </ul>
      <p className="del-note">No se puede borrar con un pedido en curso, un pago en revisión o dinero por cobrar. El dueño de un local primero debe dejarlo a otra persona o darlo de baja desde Soporte.</p>
      {isAuthenticated ? (
        <form className="del-form" onSubmit={remove} noValidate>
          <label className="del-label" htmlFor="del-word">Para borrar la cuenta <strong>@{user?.username}</strong>, escribe {WORD}</label>
          <input id="del-word" className="au-input del-input" autoComplete="off" autoCapitalize="characters" value={word} onChange={(e) => setWord(e.target.value)} />
          {problem && <p className="au-error" role="alert">{problem}</p>}
          <button type="submit" className="au-btn au-btn-primary" disabled={busy}>{busy ? "Eliminando..." : "Eliminar mi cuenta"}</button>
        </form>
      ) : (
        <>
          <Link className="au-btn au-btn-primary" to="/login?returnTo=/eliminar-cuenta">Entrar para eliminarla</Link>
          <p className="del-note">¿No puedes entrar? <Link to="/recuperar">Recupera tu contraseña</Link> o pídelo en <Link to="/support">Soporte</Link>.</p>
        </>
      )}
    </AuthShell>
  );
};
