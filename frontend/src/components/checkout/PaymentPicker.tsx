import React from "react";
import { Banknote, Check, CreditCard, Landmark } from "lucide-react";
import { PAYMENT_LABEL, type PaymentMethod } from "../../utils/checkoutSteps";

interface BankAccount {
  id: number | string;
  bank: string;
  accountType: string;
  accountNumber: string;
  ownerName: string;
  ownerDoc: string;
  ownerEmail?: string;
  qrImage?: string;
}

interface Props {
  method: PaymentMethod;
  onMethod: (method: PaymentMethod) => void;
  cashText: string;
  cardEnabled: boolean;
  cardTransactionId: string;
  onPayCard: () => void;
  // Only the restaurant's real accounts; without them, transfer is not offered
  accounts: BankAccount[];
  accountId: string;
  onAccount: (id: string) => void;
  transferText: React.ReactNode;
  receipt: string;
  onReceipt: (dataUrl: string) => void;
}

export const PaymentPicker: React.FC<Props> = (p) => {
  const account = p.accounts.find((a) => String(a.id) === p.accountId);
  const options = [
    { id: "CASH" as const, Icon: Banknote, text: p.cashText, off: false },
    ...(p.accounts.length ? [{ id: "TRANSFER" as const, Icon: Landmark, text: "A la cuenta del restaurante. Subes la foto del comprobante.", off: false }] : []),
    { id: "CARD" as const, Icon: CreditCard, text: p.cardEnabled ? "Pagas ahora con tu tarjeta." : "Disponible pronto.", off: !p.cardEnabled },
  ];

  return (
    <>
      <ul className="ck-places" role="radiogroup" aria-label="Forma de pago">
        {options.map(({ id, Icon, text, off }) => (
          <li key={id} className={p.method === id ? "ck-place is-on" : "ck-place"}>
            <button type="button" className="ck-place-main" role="radio" aria-checked={p.method === id} disabled={off} onClick={() => p.onMethod(id)}>
              <Icon size={20} aria-hidden="true" />
              <span>
                <strong>{PAYMENT_LABEL[id]}</strong>
                <span>{text}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {p.method === "CARD" && (p.cardTransactionId ? (
        <p className="ck-ok"><Check size={18} aria-hidden="true" /> Pago recibido. Transacción {p.cardTransactionId}</p>
      ) : (
        <button type="button" className="ck-dark-btn" onClick={p.onPayCard}>Pagar con tarjeta</button>
      ))}

      {p.method === "TRANSFER" && p.accounts.length > 0 && (
        <div className="ck-transfer">
          <p data-testid="payment-split">{p.transferText}</p>
          {p.accounts.length > 1 && (
            <div className="input-group">
              <label htmlFor="ck-account">Cuenta del restaurante</label>
              <select id="ck-account" className="input-field" value={p.accountId} onChange={(e) => p.onAccount(e.target.value)}>
                {p.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.bank}, {a.accountType === "ahorros" ? "ahorros" : "corriente"}</option>
                ))}
              </select>
            </div>
          )}
          {account && (
            <dl className="ck-account">
              <div><dt>Banco</dt><dd>{account.bank}</dd></div>
              <div><dt>Cuenta de {account.accountType === "ahorros" ? "ahorros" : "corriente"}</dt><dd>{account.accountNumber}</dd></div>
              <div><dt>Titular</dt><dd>{account.ownerName}</dd></div>
              <div><dt>RUC o cédula</dt><dd>{account.ownerDoc}</dd></div>
              {account.ownerEmail && <div><dt>Correo</dt><dd>{account.ownerEmail}</dd></div>}
              {account.qrImage && <img src={account.qrImage} alt="Código QR para pagar" />}
            </dl>
          )}
          <div className="input-group">
            <label htmlFor="ck-receipt">Foto del comprobante</label>
            <input
              id="ck-receipt"
              type="file"
              accept="image/*"
              className="input-field"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onloadend = () => p.onReceipt(reader.result as string);
                reader.readAsDataURL(file);
              }}
            />
          </div>
          {p.receipt && <p className="ck-ok"><Check size={18} aria-hidden="true" /> Comprobante cargado.</p>}
        </div>
      )}
    </>
  );
};
