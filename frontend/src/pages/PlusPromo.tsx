import React, { useState } from "react";
import { PlusCheckout, type PlusPlan } from "../components/PlusCheckout";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { apiRequest } from "../utils/api";
import {
  ArrowRight,
  ShieldCheck, 
  Heart,
  Sparkles,
  Zap,
  Loader2,
  X
} from "lucide-react";
import "../styles/plus.css";

export const PlusPromo: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  const [plans, setPlans] = useState<PlusPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);

  React.useEffect(() => {
    // Sin sesión la sección de planes no se muestra; no se piden al servidor.
    if (!isAuthenticated) {
      setLoadingPlans(false);
      return;
    }
    fetchPlans();
  }, [isAuthenticated]);
  const fetchPlans = async () => {
      try {
        const res = await apiRequest("/saas/plans");
        if (res.success) {
          setPlans(res.plans || []);
        }
      } catch (err) {
        console.error("Error loading plans in promo page:", err);
      } finally {
        setLoadingPlans(false);
      }
    };
  useLive({ topics: ["plans"], enabled: isAuthenticated }, fetchPlans);

  React.useEffect(() => {
    if (location.hash !== "#pricing-plans") return;
    const timer = window.setTimeout(() => {
      document.getElementById("pricing-plans")?.scrollIntoView({ behavior: "smooth" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  // Scroll to plans
  const scrollToPlans = () => {
    document.getElementById("pricing-plans")?.scrollIntoView({ behavior: "smooth" });
  };

  const [selectedPlan, setSelectedPlan] = useState<PlusPlan | null>(null);
  const isCustomer = user?.role === "CUSTOMER";

  return (
    <div className="px-page" style={{ 
      minHeight: "100vh", 
      backgroundColor: "var(--bg-primary)", 
      color: "var(--text-primary)", 
      fontFamily: "var(--font-body)", 
      overflowX: "hidden" 
    }}>
      {/* Navbar overlay */}
      <nav style={{ 
        display: "flex", 
        justifyContent: "space-between", 
        alignItems: "center", 
        padding: "20px 40px", 
        maxWidth: "1200px", 
        margin: "0 auto",
        borderBottom: "1px solid var(--border-light)"
      }}>
        <Link to="/restaurants" style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--text-primary)", textDecoration: "none", fontWeight: 800, fontSize: "20px" }}>
          <span style={{ color: "var(--brand-red)" }}>GoEats</span> <span style={{ color: "var(--brand-yellow)" }}>Plus</span>
        </Link>
        <div style={{ display: "flex", gap: "20px", alignItems: "center" }}>
          <Link to="/restaurants" style={{ color: "var(--text-secondary)", textDecoration: "none", fontSize: "14px", fontWeight: 500 }}>
            Inicio
          </Link>
          {isAuthenticated && user ? (
            <Link to="/customer/dashboard" style={{ 
              backgroundColor: "var(--text-primary)", 
              color: "var(--bg-primary)", 
              border: "none", 
              padding: "8px 18px", 
              borderRadius: "var(--r-ctl)", 
              fontWeight: "bold", 
              fontSize: "14px", 
              textDecoration: "none"
            }}>
              Mi Panel
            </Link>
          ) : (
            <Link to="/login?role=customer&mode=register" style={{ 
              backgroundColor: "var(--text-primary)", 
              color: "var(--bg-primary)", 
              border: "none", 
              padding: "8px 18px", 
              borderRadius: "var(--r-ctl)", 
              fontWeight: "bold", 
              fontSize: "14px", 
              textDecoration: "none"
            }}>
              Crear cuenta
            </Link>
          )}
        </div>
      </nav>

      {/* Inicio (22 nov, estilo de la plantilla): durazno suave, titulo grande con trazo amarillo
          y un ticket del envio en $0 con el sello de la boca */}
      <section className="px-hero">
        <div className="px-hero-copy">
          <span className="px-chip">
            <Sparkles size={14} /> Club GoEats Plus
          </span>
          <h1>
            Tus comidas favoritas, con <span className="ge-mark">envíos gratis</span> e ilimitados.
          </h1>
          <p>
            Únete a <strong>GoEats Plus</strong> y despídete del costo de envío. Tus pedidos van primero y el
            motorizado recibe un bono por cada uno.
          </p>
          <button type="button" className="px-cta" onClick={scrollToPlans}>
            Ver los planes <ArrowRight size={18} />
          </button>
        </div>
        <div className="px-ticket" aria-hidden="true">
          <span className="px-ticket-seal">
            <img src="/brand/boca-negra.png" alt="" />
          </span>
          <small>Con GoEats Plus</small>
          <strong>Envío a domicilio</strong>
          <span className="px-ticket-price">$0.00</span>
          <span className="px-ticket-note">En todos tus pedidos a domicilio</span>
        </div>
      </section>

      {/* Beneficios: tarjetas blancas con el icono en un circulo de color */}
      <section className="px-benefits">
        <article className="px-benefit">
          <span className="px-benefit-ico tone-yellow">
            <Zap size={26} />
          </span>
          <h3>Envíos gratis ilimitados</h3>
          <p>
            Pide a cualquier local de GoEats las veces que quieras. El envío a domicilio siempre cuesta $0.00, y los
            platos en promoción te salen más baratos.
          </p>
        </article>
        <article className="px-benefit">
          <span className="px-benefit-ico tone-red">
            <Heart size={26} />
          </span>
          <h3>Apoyo al repartidor</h3>
          <p>
            Tu envío gratis no le cuesta al motorizado: no paga comisión por tu pedido y recibe un{" "}
            <strong>bono de $0.50</strong> que paga GoEats.
          </p>
        </article>
        <article className="px-benefit">
          <span className="px-benefit-ico tone-black">
            <ShieldCheck size={26} />
          </span>
          <h3>Prioridad y soporte</h3>
          <p>
            Tus pedidos llegan a cocina con prioridad y se asignan al motorizado más cercano. Si pasa algo, te
            atendemos primero.
          </p>
        </article>
      </section>

      {/* Pricing packages */}
      <section id="pricing-plans" style={{ 
        backgroundColor: "var(--bg-secondary)", 
        padding: "80px 20px", 
        borderTop: "1px solid var(--border-light)"
      }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", textAlign: "center" }}>
          <h2 style={{ fontSize: "clamp(24px, 5vw, 36px)", fontWeight: 800, margin: "0 0 10px 0", color: "var(--text-primary)" }}>Elige tu plan</h2>
          <p style={{ color: "var(--text-secondary)", margin: "0 0 40px 0", fontSize: "14px" }}>Mira los planes y elige el que más te sirva.</p>

          {!isAuthenticated ? (
            <div style={{ maxWidth: "560px", margin: "0 auto", padding: "30px 24px", border: "1px solid var(--border-light)", borderRadius: "16px", backgroundColor: "var(--bg-primary)" }}>
              <h3 style={{ margin: "0 0 10px", color: "var(--text-primary)" }}>Regístrate para ver los planes</h3>
              <p style={{ color: "var(--text-secondary)", margin: "0 0 20px", fontSize: "14px", lineHeight: 1.5 }}>
                Para consultar los planes de suscripción de GoEats Plus, primero necesitas crear una cuenta.
              </p>
              <Link
                to="/login?role=customer&mode=register&returnTo=%2Fplus%23pricing-plans"
                className="glow-btn"
                style={{ display: "inline-flex", padding: "12px 22px", borderRadius: "24px", textDecoration: "none", fontWeight: 700 }}
              >
                Crear cuenta
              </Link>
            </div>
          ) : <div style={{ 
            display: "grid", 
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", 
            gap: "24px",
            alignItems: "stretch"
          }}>
            {loadingPlans ? (
              <div style={{ display: "flex", justifyContent: "center", padding: "30px", width: "100%" }}>
                <Loader2 className="spinner" size={32} style={{ animation: "spin 1s linear infinite" }} />
              </div>
            ) : plans.filter(p => p.type === "PLUS_SUBSCRIPTION").length === 0 ? (
              <p style={{ color: "var(--text-secondary)" }}>No hay planes de suscripción disponibles.</p>
            ) : (
              plans.filter(p => p.type === "PLUS_SUBSCRIPTION").map((plan) => {
                const isRecommended = plan.discount && plan.discount.toLowerCase().includes("ahorra 33%") || plan.name.includes("Anual");
                return (
                  <div key={plan.id} style={{ 
                    backgroundColor: "var(--bg-primary)", 
                    border: isRecommended ? "2px solid var(--brand-yellow)" : "1px solid var(--border-light)", 
                    borderRadius: "16px", 
                    padding: "40px 30px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "20px",
                    textAlign: "left",
                    position: "relative"
                  }}>
                    {plan.discount && (
                      <div style={{
                        position: "absolute",
                        top: "-12px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        backgroundColor: "var(--brand-yellow)",
                        color: "#000000",
                        fontSize: "13px",
                        fontWeight: 900,
                        padding: "4px 12px",
                        borderRadius: "var(--r-tag)",
                        letterSpacing: "0.5px"
                      }}>
                        {plan.discount.toUpperCase()}
                      </div>
                    )}
                    <h3 style={{ fontSize: "18px", color: isRecommended ? "#f86015" : "var(--text-secondary)", margin: 0 }}>{plan.name}</h3>
                    <div style={{ display: "flex", alignItems: "baseline" }}>
                      <span style={{ fontSize: "42px", fontWeight: 900 }}>${plan.amount.toFixed(2)}</span>
                      <span style={{ color: "var(--text-secondary)", fontSize: "14px", marginLeft: "4px" }}>/ {plan.period || "mes"}</span>
                    </div>
                    <p style={{ color: "var(--text-secondary)", fontSize: "13px", margin: 0 }}>{plan.description}</p>
                    <ul style={{ paddingLeft: "20px", color: "var(--text-primary)", fontSize: "13px", margin: 0, display: "flex", flexDirection: "column", gap: "12px" }}>
                      <li>Envíos gratis ilimitados ($0.00)</li>
                      <li>Mejor precio en los platos en promoción</li>
                      <li>Bono de $0.50 para el repartidor</li>
                      <li>Despacho prioritario en cocina</li>
                      <li>Soporte al cliente preferencial</li>
                    </ul>
                    <button 
                      onClick={() => setSelectedPlan(plan)}
                      disabled={!isCustomer}
                      style={{ 
                        marginTop: "auto", 
                        backgroundColor: isRecommended ? "var(--brand-yellow)" : "var(--surface)", 
                        color: isRecommended ? "var(--brand-black)" : "var(--text-primary)", 
                        border: isRecommended ? "none" : "1px solid var(--border-light)", 
                        padding: "12px", 
                        borderRadius: "8px", 
                        fontWeight: "bold", 
                        cursor: "pointer",
                        boxShadow: isRecommended ? "0 4px 12px color-mix(in srgb, var(--brand-yellow) 20%, transparent)" : "0 2px 4px rgba(0,0,0,0.05)"
                      }}
                    >
                      {!isCustomer ? "Solo para clientes" : user?.isPlus ? "Renovar" : "Elegir este plan"}
                    </button>
                  </div>
                );
              })
            )}
          </div>}
        </div>
      </section>

      {/* Footer */}
      <footer style={{ 
        textAlign: "center", 
        padding: "40px 20px", 
        color: "var(--text-secondary)", 
        fontSize: "13px",
        borderTop: "1px solid var(--border-light)",
        backgroundColor: "var(--bg-secondary)"
      }}>
        &copy; {new Date().getFullYear()} GoEats · Hecho en Loja.
      </footer>

      {selectedPlan && (
        <div className="global-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setSelectedPlan(null); }}>
          <div className="global-modal-card" role="dialog" aria-modal="true" aria-labelledby="plus-buy" style={{ maxWidth: "440px", padding: "20px" }}>
            <div className="pk-head">
              <h2 id="plus-buy">{user?.isPlus ? "Renovar GoEats Plus" : "Comprar GoEats Plus"}</h2>
              <button type="button" onClick={() => setSelectedPlan(null)} aria-label="Cerrar"><X size={22} aria-hidden="true" /></button>
            </div>
            <PlusCheckout plan={selectedPlan} />
          </div>
        </div>
      )}
    </div>
  );
};
