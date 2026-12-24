import React, { useEffect, useId } from "react";
import { X } from "lucide-react";

// Window of the administrator: title, content and the buttons at the end. Escape closes it.
export const AdminModal: React.FC<{
  title: string;
  subtitle?: string;
  width?: number;
  onClose?: () => void; // Without it, the person has to choose one of its buttons
  children: React.ReactNode;
}> = ({ title, subtitle, width = 520, onClose, children }) => {
  const titleId = useId();
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      // A message of the app on top (.app-dialog) is closed first
      if (e.key === "Escape" && !document.querySelector(".app-dialog")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="global-modal-overlay">
      <div className="global-modal-card adm-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ maxWidth: width }}>
        <div className="adm-modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {onClose && (
            <button type="button" className="adm-btn is-icon" onClick={onClose} aria-label="Cerrar">
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
};
