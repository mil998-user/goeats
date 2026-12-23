import React from "react";
import { Check } from "lucide-react";
import { STEP_LABEL, type CheckoutStep } from "../../utils/checkoutSteps";

export const StepsHeader: React.FC<{
  steps: CheckoutStep[];
  current: CheckoutStep;
  onGo: (step: CheckoutStep) => void;
}> = ({ steps, current, onGo }) => {
  const now = steps.indexOf(current);
  return (
    <nav aria-label={`Paso ${now + 1} de ${steps.length}`}>
      <ol className="ck-steps">
        {steps.map((step, index) => (
          <li key={step} className={index < now ? "is-done" : index === now ? "is-now" : undefined}>
            <button type="button" disabled={index >= now} aria-current={index === now ? "step" : undefined} onClick={() => onGo(step)}>
              {index < now ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : <span aria-hidden="true">{index + 1}</span>}
              {STEP_LABEL[step]}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
};
