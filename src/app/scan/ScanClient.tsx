"use client";

import { useActionState, useRef, useState } from "react";
import BarcodeScanner from "@/components/BarcodeScanner";
import { resolveIdentifier } from "./actions";
import type { ScanState } from "./actions";

export default function ScanClient() {
  const [state, formAction, pending] = useActionState(resolveIdentifier, undefined);
  const [identifier, setIdentifier] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const errorId = "scan-form-error";

  function handleDetected(code: string) {
    setIdentifier(code);
    // Submit immediately so the user doesn't have to click.
    setTimeout(() => formRef.current?.requestSubmit(), 0);
  }

  return (
    <div className="w-full max-w-[24rem] flex flex-col items-center gap-xl">
      <BarcodeScanner onDetected={handleDetected} />

      <div className="w-full flex items-center gap-sm" role="separator" aria-orientation="horizontal">
        <div className="flex-1 h-px bg-outline-variant" />
        <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
          or enter manually
        </span>
        <div className="flex-1 h-px bg-outline-variant" />
      </div>

      <form ref={formRef} action={formAction} className="flex flex-col gap-md w-full" aria-describedby={state?.error ? errorId : undefined}>
        <div className="flex flex-col gap-xs">
          <label htmlFor="field-identifier" className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider">
            Barcode or product name
          </label>
          <input
            id="field-identifier"
            name="identifier"
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. 5010970032012 or CeraVe PM"
            aria-describedby={state?.error ? errorId : undefined}
            className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-md py-md text-body-md text-on-surface focus:border-primary transition-colors"
          />
        </div>
        {state?.error && (
          <p id={errorId} role="alert" aria-live="assertive" className="text-error font-body-sm text-body-sm">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending || !identifier.trim()}
          aria-busy={pending}
          className="w-full bg-primary text-on-primary rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider shadow-sm hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-sm"
        >
          <span className="material-symbols-outlined text-icon-sm" aria-hidden="true">search</span>
          {pending ? "Looking up…" : "Look up product"}
        </button>
      </form>
    </div>
  );
}
