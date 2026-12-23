import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Link2Off, WifiOff } from "lucide-react";
import { AuthShell } from "../components/auth/AuthShell";
import { PasswordField } from "../components/auth/AuthField";
import { useAuth } from "../context/AuthContext";
import { apiRequest, OFFLINE_MESSAGE } from "../utils/api";
import { getPasswordError } from "../utils/accountValidation";

type Status = "checking" | "ready" | "bad" | "offline" | "done";

// Step 2: opened from the e-mail, /nueva-contrasena#token
const ResetForm: React.FC<{ token: string }> = ({ token }) => {
  const navigate = useNavigate();
  const { isAuthenticated, logout } = useAuth();
  const [status, setStatus] = useState<Status>("checking");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const checkLink = useCallback(() => {
    apiRequest("/auth/reset-password/check", { method: "POST", body: JSON.stringify({ token }) })
      .then((res) => {
        setUsername(res.username);
        setError(null);
        setStatus("ready");
      })
      .catch((err: Error) => {
        setError(err.message);
        setStatus(err.message === OFFLINE_MESSAGE ? "offline" : "bad");
      });
  }, [token]);

  useEffect(() => {
    checkLink();
  }, [checkLink]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = getPasswordError(password) || (password !== repeated ? "Las dos contraseñas no son iguales." : null);
    setError(problem);
    if (problem) return;
    setLoading(true);
    try {
      await apiRequest("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
      // Whoever was logged in on this phone logs in again with the new password
      if (isAuthenticated) logout();
      setStatus("done");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (status === "checking") {
    return (
      <div className="au-head" role="status">
        <h1>Revisando tu enlace...</h1>
      </div>
    );
  }

  if (status === "bad" || status === "offline") {
    const offline = status === "offline";
    return (
      <div className="au-done" role="alert">
        <span className="au-done-icon is-off">{offline ? <WifiOff size={28} /> : <Link2Off size={28} />}</span>
        <h1>{offline ? "Sin conexión" : "Este enlace no sirve"}</h1>
        <p>{error}</p>
        <button
          type="button"
          className="au-btn au-btn-primary"
          onClick={() => {
            if (!offline) return navigate("/recuperar");
            setStatus("checking");
            checkLink();
          }}
        >
          {offline ? "Intentar de nuevo" : "Pedir un enlace nuevo"}
        </button>
      </div>
    );
  }

  if (status === "done") {
    return (
      <div className="au-done" role="status">
        <span className="au-done-icon">
          <Check size={30} />
        </span>
        <h1>Contraseña cambiada</h1>
        <p>
          Entra con tu usuario <strong>{username}</strong> y tu contraseña nueva. Cerramos tu sesión en los demás
          dispositivos.
        </p>
        <button
          type="button"
          className="au-btn au-btn-primary"
          onClick={() => navigate("/login", { replace: true, state: { account: username } })}
        >
          Iniciar sesión <ArrowRight size={18} />
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="au-head">
        <h1>Elige una contraseña nueva</h1>
        <p>
          Es para el usuario <strong>{username}</strong>.
        </p>
      </div>
      {error && (
        <p className="au-error" role="alert">
          {error}
        </p>
      )}
      <form className="au-step" onSubmit={handleSubmit} noValidate>
        {/* Lets the password manager know which account it is */}
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <PasswordField
          label="Contraseña nueva"
          placeholder="Escríbela aquí"
          hint="Al menos 8 caracteres, con letras y números."
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
        />
        <PasswordField
          label="Repítela"
          placeholder="Escríbela otra vez"
          autoComplete="new-password"
          value={repeated}
          onChange={setRepeated}
        />
        <button type="submit" className="au-btn au-btn-primary" disabled={loading}>
          {loading ? "Guardando..." : "Guardar contraseña"}
        </button>
      </form>
    </>
  );
};

export const ResetPassword: React.FC = () => {
  const navigate = useNavigate();
  const token = useLocation().hash.slice(1);
  return (
    <AuthShell backLabel="Iniciar sesión" onBack={() => navigate("/login")}>
      <ResetForm key={token} token={token} />
    </AuthShell>
  );
};
