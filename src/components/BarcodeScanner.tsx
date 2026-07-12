"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

interface Props {
  onDetected: (code: string) => void;
}

/**
 * Camera barcode scanner (EAN/UPC/etc) using @zxing/browser.
 * Renders a button to start the camera; on detection calls onDetected and stops.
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
        (result, err) => {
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
    } catch (e) {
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

  return (
    <div className="flex flex-col items-center gap-sm w-full">
      {!active ? (
        <button
          type="button"
          onClick={start}
          className="w-full bg-surface-variant text-on-surface rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider hover:bg-outline-variant transition-colors flex items-center justify-center gap-sm"
        >
          <span className="material-symbols-outlined text-icon-sm">camera</span>
          Scan with camera
        </button>
      ) : (
        <button
          type="button"
          onClick={stop}
          className="w-full bg-secondary-container text-on-secondary-container rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider transition-colors flex items-center justify-center gap-sm"
        >
          <span className="material-symbols-outlined text-icon-sm">close</span>
          Stop camera
        </button>
      )}
      {active && (
        <div className="w-full max-w-[24rem] rounded-2xl overflow-hidden border border-outline-variant">
          <video ref={videoRef} className="w-full" muted playsInline aria-label="Live camera preview for barcode scanning" />
        </div>
      )}
      {error && (
        <p role="alert" className="text-error font-body-sm text-body-sm text-center">{error}</p>
      )}
    </div>
  );
}
