import React from "react";
import { BookOpen, Smartphone } from "lucide-react";
import "../styles/table-qr.css";

interface QrOrderingChoiceProps {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

const OPTIONS = [
  { value: true, icon: Smartphone, title: "Ver el menú y pedir", text: "Envía su pedido desde el celular, sin esperar al mesero." },
  { value: false, icon: BookOpen, title: "Solo ver el menú", text: "Mira platos y precios. El pedido lo toma el mesero." },
];

// The owner decides what the customers can do when they scan the QR of their table
export const QrOrderingChoice: React.FC<QrOrderingChoiceProps> = ({ value, onChange, disabled }) => (
  <div className="tq-choice" role="group" aria-label="Qué puede hacer el cliente al escanear el QR de su mesa">
    {OPTIONS.map((option) => (
      <button key={option.title} type="button" aria-pressed={value === option.value} disabled={disabled} onClick={() => value !== option.value && onChange(option.value)}>
        <option.icon size={22} aria-hidden="true" />
        <span>
          <strong>{option.title}</strong>
          {option.text}
        </span>
      </button>
    ))}
  </div>
);
