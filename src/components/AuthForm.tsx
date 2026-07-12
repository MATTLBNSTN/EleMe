"use client";

import { useActionState } from "react";
import type { AuthState } from "@/app/(auth)/signup/actions";

interface Props {
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
  submitLabel: string;
  fields: Array<{ name: string; label: string; type: string; autoComplete: string }>;
  footer?: React.ReactNode;
}

export default function AuthForm({ action, submitLabel, fields, footer }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const errorId = "auth-form-error";

  return (
    <form action={formAction} className="flex flex-col gap-md w-full" aria-describedby={state?.error ? errorId : undefined}>
      {fields.map((f) => {
        const id = `field-${f.name}`;
        return (
          <div key={f.name} className="flex flex-col gap-xs">
            <label htmlFor={id} className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider">
              {f.label}
            </label>
            <input
              id={id}
              name={f.name}
              type={f.type}
              autoComplete={f.autoComplete}
              required
              aria-describedby={state?.error ? errorId : undefined}
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-md py-md text-body-md text-on-surface focus:border-primary transition-colors"
            />
          </div>
        );
      })}
      {state?.error && (
        <p id={errorId} role="alert" aria-live="assertive" className="text-error font-body-sm text-body-sm">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="w-full bg-primary text-on-primary rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider shadow-sm hover:opacity-90 transition-opacity disabled:opacity-60"
      >
        {pending ? "Please wait…" : submitLabel}
      </button>
      {footer}
    </form>
  );
}
