import React, { useState, useEffect } from "react";
import { apiRequest } from "../../utils/api";
import { ChevronDown, ExternalLink, Search } from "lucide-react";

interface EmailLog {
  id: number;
  userId: number | null;
  recipientEmail: string;
  type: string;
  template: string;
  subject: string;
  status: "PENDING" | "SENDING" | "SENT" | "FAILED";
  providerMessageId: string | null;
  error: string | null;
  eventId: string | null;
  metadataJson: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface EmailStats {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  gmailConfig: {
    isReady: boolean;
    isOAuthReady?: boolean;
    isGmailSmtp?: boolean;
    smtpHost?: string;
    user: string | null;
    hasClientId: boolean;
    hasClientSecret: boolean;
    hasRefreshToken: boolean;
  };
}

export const EmailNotificationsTab: React.FC = () => {
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [stats, setStats] = useState<EmailStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  // Test email state
  const [testEmail, setTestEmail] = useState("");
  const [testRole, setTestRole] = useState<"CUSTOMER" | "DRIVER" | "RESTAURANT">("CUSTOMER");
  const [sendingTest, setSendingTest] = useState(false);
  const [testMessage, setTestMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Retry state
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [retryingAll, setRetryingAll] = useState(false);

  // Direct config state
  const [refreshTokenInput, setRefreshTokenInput] = useState("");
  const [appPasswordInput, setAppPasswordInput] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [logsRes, statsRes] = await Promise.all([
        apiRequest(`/notifications/logs?status=${filterStatus}&search=${encodeURIComponent(searchTerm)}`),
        apiRequest("/notifications/stats"),
      ]);
      setLogs(logsRes.logs || []);
      setStats(statsRes.stats || null);
      setFailed(false);
    } catch (err: any) {
      console.error("Error loading email notifications:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filterStatus]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmail) return;

    try {
      setSendingTest(true);
      setTestMessage(null);
      const res = await apiRequest("/notifications/test-email", {
        method: "POST",
        body: JSON.stringify({ to: testEmail, role: testRole }),
      });
      setTestMessage({ text: res.message || "Correo de prueba enviado con éxito", type: "success" });
      loadData();
    } catch (err: any) {
      setTestMessage({ text: err.message || "Error al enviar correo de prueba", type: "error" });
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetry = async (id: number) => {
    try {
      setRetryingId(id);
      await apiRequest(`/notifications/retry/${id}`, { method: "POST" });
      loadData();
    } catch (err: any) {
      alert("Error al reintentar: " + err.message);
    } finally {
      setRetryingId(null);
    }
  };

  const handleRetryAll = async () => {
    setRetryingAll(true);
    try {
      const res = await apiRequest("/notifications/retry-all", { method: "POST" });
      if (res.message) {
        alert(res.message);
      }
      await loadData();
    } catch (e: any) {
      alert("Error al reintentar correos: " + e.message);
    } finally {
      setRetryingAll(false);
    }
  };

  const handleSaveRefreshToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refreshTokenInput.trim()) return;
    setSavingConfig(true);
    setConfigSuccessMsg(null);
    try {
      const res = await apiRequest("/notifications/config", {
        method: "POST",
        body: JSON.stringify({
          gmailUser: "eatsgo015@gmail.com",
          gmailRefreshToken: refreshTokenInput.trim(),
        }),
      });
      if (res.success) {
        setConfigSuccessMsg("La conexión con Gmail quedó activa.");
        setRefreshTokenInput("");
        loadData();
      }
    } catch (err: any) {
      alert("Error al guardar: " + err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveAppPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appPasswordInput.trim()) return;
    setSavingConfig(true);
    setConfigSuccessMsg(null);
    try {
      const res = await apiRequest("/notifications/config", {
        method: "POST",
        body: JSON.stringify({
          smtpHost: "smtp.gmail.com",
          smtpPort: 465,
          smtpSecure: true,
          smtpUser: "eatsgo015@gmail.com",
          smtpPass: appPasswordInput.trim().replace(/\s+/g, ""),
        }),
      });
      if (res.success) {
        setConfigSuccessMsg("La conexión con Gmail quedó activa.");
        setAppPasswordInput("");
        loadData();
      }
    } catch (err: any) {
      alert("Error al guardar: " + err.message);
    } finally {
      setSavingConfig(false);
    }
  };


  const connected = stats?.gmailConfig.isReady;
  const STATUS: Record<EmailLog["status"], [string, string]> = {
    SENT: ["Enviado", "is-good"],
    FAILED: ["No se envió", "is-bad"],
    SENDING: ["Enviando", "is-wait"],
    PENDING: ["En espera", "is-wait"],
  };

  return (
    <>
      {failed && (
        <div className="adm-note is-bad" role="alert">
          <span>No se pudieron cargar los correos.</span>
          <button type="button" className="adm-btn" onClick={loadData}>Reintentar</button>
        </div>
      )}
      {configSuccessMsg && <p className="adm-note is-good" role="status">{configSuccessMsg}</p>}

      {stats && (
        <section className="adm-block">
          <div className={`adm-note${connected ? " is-good" : ""}`}>
            {connected ? `Gmail conectado${stats.gmailConfig.user ? `: ${stats.gmailConfig.user}` : ""}` : "Gmail no está conectado: los correos no salen hasta que lo conectes."}
          </div>
          <dl className="adm-now is-three">
            <div><dt>Registrados</dt><dd>{stats.total}</dd></div>
            <div><dt>Enviados</dt><dd>{stats.sent}</dd></div>
            <div><dt>Sin enviar por error</dt><dd>{stats.failed}</dd></div>
          </dl>
          <details className="adm-more">
            <summary>{connected ? "Cambiar la conexión" : "Conectar Gmail"} <ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="adm-form is-two" style={{ paddingTop: "8px" }}>
              <form onSubmit={handleSaveAppPassword} className="adm-form" style={{ alignContent: "start" }}>
                <label className="adm-field">
                  Con una contraseña de aplicación (lo más fácil)
                  <input type="password" autoComplete="off" className="input-field" placeholder="16 letras" value={appPasswordInput} onChange={(e) => setAppPasswordInput(e.target.value)} />
                  <small>Entra a Google con eatsgo015@gmail.com, crea una contraseña con el nombre GoEats y pega aquí las 16 letras.</small>
                </label>
                <div className="adm-more-body">
                  <a className="adm-btn" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Abrir Google <ExternalLink size={15} aria-hidden="true" /></a>
                  <button type="submit" className="adm-btn is-dark" disabled={savingConfig || !appPasswordInput.trim()}>{savingConfig ? "Guardando..." : "Conectar"}</button>
                </div>
              </form>
              <form onSubmit={handleSaveRefreshToken} className="adm-form" style={{ alignContent: "start" }}>
                <label className="adm-field">
                  Con la API de Gmail (para el técnico)
                  <input type="password" autoComplete="off" className="input-field" placeholder="Refresh token" value={refreshTokenInput} onChange={(e) => setRefreshTokenInput(e.target.value)} />
                  <small>Necesita GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET en el servidor. Con esos datos, autoriza Gmail en OAuth Playground y copia el refresh token.</small>
                </label>
                <div className="adm-more-body">
                  <a className="adm-btn" href="https://developers.google.com/oauthplayground" target="_blank" rel="noreferrer">Abrir OAuth Playground <ExternalLink size={15} aria-hidden="true" /></a>
                  <button type="submit" className="adm-btn is-dark" disabled={savingConfig || !refreshTokenInput.trim()}>{savingConfig ? "Guardando..." : "Conectar"}</button>
                </div>
              </form>
            </div>
          </details>
        </section>
      )}

      <section className="adm-block">
        <div className="adm-block-head"><h2>Enviar una prueba</h2></div>
        <form onSubmit={handleSendTest} className="adm-tools">
          <input type="email" required className="input-field" aria-label="Correo que recibe la prueba" placeholder="Tu correo" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} style={{ flex: "1 1 240px" }} />
          <select className="input-field" aria-label="Correo de ejemplo" value={testRole} onChange={(e) => setTestRole(e.target.value as typeof testRole)} style={{ flex: "0 1 260px" }}>
            <option value="CUSTOMER">Bienvenida a un cliente</option>
            <option value="DRIVER">Bienvenida a un motorizado</option>
            <option value="RESTAURANT">Solicitud de un restaurante</option>
          </select>
          <button type="submit" className="adm-btn is-dark" disabled={sendingTest}>{sendingTest ? "Enviando..." : "Enviar prueba"}</button>
        </form>
        {testMessage && <p className={`adm-note ${testMessage.type === "success" ? "is-good" : "is-bad"}`} role="status">{testMessage.text}</p>}
      </section>

      <section className="adm-block">
        <div className="adm-block-head">
          <h2>Historial</h2>
          {logs.some((l) => l.status === "FAILED") && (
            <button type="button" className="adm-btn" onClick={handleRetryAll} disabled={retryingAll}>{retryingAll ? "Reintentando..." : "Reintentar los que fallaron"}</button>
          )}
        </div>
        <form onSubmit={handleSearchSubmit} className="adm-tools">
          <label className="adm-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" className="input-field" aria-label="Buscar correo" placeholder="Correo o asunto" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </label>
          <select className="input-field" aria-label="Estado" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ flex: "0 1 180px" }}>
            <option value="ALL">Todos</option>
            <option value="SENT">Enviados</option>
            <option value="FAILED">Con error</option>
            <option value="SENDING">Enviando</option>
          </select>
          <button type="submit" className="adm-btn">Buscar</button>
        </form>
        {logs.length === 0 ? (
          !failed && <p className="adm-empty">{loading ? "Cargando..." : "No hay correos con esos filtros."}</p>
        ) : (
          <ul className="adm-list">
            {logs.map((log) => {
              const [label, tone] = STATUS[log.status] ?? [log.status, ""];
              return (
                <li key={log.id} className="adm-row">
                  <div className="adm-row-main">
                    <div className="adm-row-name">
                      {log.subject}
                      <span className={`adm-tag ${tone}`}>{label}</span>
                    </div>
                    <div className="adm-meta">
                      <span>{log.recipientEmail}</span>
                      <span>{new Date(log.createdAt).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" })}</span>
                    </div>
                    {log.status === "FAILED" && log.error && (
                      <details className="adm-more">
                        <summary>Ver el error <ChevronDown size={16} aria-hidden="true" /></summary>
                        <p className="adm-meta">{log.error}</p>
                      </details>
                    )}
                  </div>
                  {log.status === "FAILED" && (
                    <div className="adm-row-end">
                      <button type="button" className="adm-btn" onClick={() => handleRetry(log.id)} disabled={retryingId === log.id}>{retryingId === log.id ? "Enviando..." : "Reintentar"}</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
};
