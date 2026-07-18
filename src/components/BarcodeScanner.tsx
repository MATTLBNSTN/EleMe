"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

interface Props {
  onDetected: (code: string) => void;
}

/**
 * Camera barcode scanner (EAN/UPC/etc) using @zxing/browser.
 * Renders a button to start the camera; on detection calls onDetected and stops.
 *
 * Swiss Minimalism styling (examples/design.md): secondary hairline buttons
 * that invert on hover, inline stroke SVG icons, square corners, and an
 * accent corner-bracket viewfinder over the video preview.
 *
 * The <video> element is always mounted (hidden until the camera starts) so
 * videoRef.current is guaranteed non-null when start() passes it to
 * decodeFromVideoDevice — previously the video only mounted *after* the
 * stream started, so the ref could be null at call time.
 */
export default function BarcodeScanner({ onDetected }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      // Cleanup camera on unmount.
      controlsRef.current?.stop();
    };
  }, []);

  async function start() {
    setError(null);
    try {
      const reader = new BrowserMultiFormatReader();
      readerRef.current = reader;
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current!,
        (result) => {
          if (result) {
            const code = result.getText();
            controls.stop();
            controlsRef.current = null;
            setActive(false);
            onDetected(code);
          }
        },
      );
      controlsRef.current = controls;
      setActive(true);
    } catch {
      setError(
        "Could not access the camera. Use the text field below to type the barcode or product name.",
      );
    }
  }

  function stop() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setActive(false);
  }

  const buttonClass =
    "inline-flex h-12 w-full items-center justify-center gap-2 border border-hairline bg-canvas px-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-canvas";

  // Accent corner brackets framing the preview — the scan motif rendered as
  // four 2px strokes, one per corner.
  const cornerClass = "pointer-events-none absolute h-5 w-5 border-accent";

  return (
    <div className="flex w-full flex-col items-stretch gap-3">
      {!active ? (
        <button type="button" onClick={start} className={buttonClass}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          Scan with camera
        </button>
      ) : (
        <button type="button" onClick={stop} className={buttonClass}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="M6 6l12 12" />
          </svg>
          Stop camera
        </button>
      )}
      <div className={`relative w-full border border-hairline ${active ? "" : "hidden"}`}>
        <span aria-hidden="true" className={`${cornerClass} left-2 top-2 border-l-2 border-t-2`} />
        <span aria-hidden="true" className={`${cornerClass} right-2 top-2 border-r-2 border-t-2`} />
        <span aria-hidden="true" className={`${cornerClass} bottom-2 left-2 border-b-2 border-l-2`} />
        <span aria-hidden="true" className={`${cornerClass} bottom-2 right-2 border-b-2 border-r-2`} />
        <video ref={videoRef} className="block w-full" muted playsInline aria-label="Live camera preview for barcode scanning" />
      </div>
      {error && (
        <p role="alert" className="text-center text-[14px] text-error">{error}</p>
      )}
    </div>
  );
}
