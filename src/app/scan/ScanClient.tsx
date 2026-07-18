"use client";

import { useActionState, useRef, useState } from "react";
import BarcodeScanner from "@/components/BarcodeScanner";
import { resolveIdentifier } from "./actions";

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

  /*
    Swiss Minimalism styling (examples/design.md): hairline divider with
    eyebrow caption, underline editorial input (same recipe as the profile
    dossier identity fields), primary accent submit with inline stroke SVG —
    no Material Symbols, no rounded corners.
  */

  return (
    <div className="flex w-full flex-col items-stretch gap-8">
      <BarcodeScanner onDetected={handleDetected} />

      <div className="flex w-full items-center gap-3" role="separator" aria-orientation="horizontal">
        <div className="h-px flex-1 bg-hairline-light" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
          or enter manually
        </span>
        <div className="h-px flex-1 bg-hairline-light" />
      </div>

      <form ref={formRef} action={formAction} className="flex w-full flex-col gap-6" aria-describedby={state?.error ? errorId : undefined}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="field-identifier" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Barcode or product name
          </label>
          <input
            id="field-identifier"
            name="identifier"
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. 5010970032012 or CeraVe PM"
            className="h-11 w-full border-b border-hairline-light bg-transparent px-0 py-2 text-[16px] text-ink placeholder:text-ink-faint transition-colors focus:border-b-2 focus:border-accent focus:pb-[7px]"
          />
        </div>
        {state?.error && (
          <p id={errorId} role="alert" aria-live="assertive" className="text-[14px] text-error">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending || !identifier.trim()}
          aria-busy={pending}
          className="inline-flex h-12 w-full items-center justify-center gap-2 bg-accent px-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-on-accent transition-colors hover:bg-accent-deep disabled:opacity-60"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          {pending ? "Looking up…" : "Look up product"}
        </button>
      </form>
    </div>
  );
}
