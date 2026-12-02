import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { useCamera } from "../lib/useCamera";
import { CameraOverlay, CameraPicker } from "./CameraOverlay";
import { validateBarcode } from "../lib/barcode";
import { Viewfinder } from "./Viewfinder";

const FORMATS = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E];

/** Live EAN-13 / EAN-8 / UPC-A / UPC-E reader. A code is accepted after two identical, checksum-valid reads. */
export function BarcodeScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const cam = useCamera({ width: { ideal: 1280 }, height: { ideal: 720 } });
  const controls = useRef<IScannerControls | null>(null);
  const lastRead = useRef<{ code: string; n: number }>({ code: "", n: 0 });
  const [torch, setTorch] = useState<boolean | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  // Decode whenever the camera goes live (first start, retry, or a different camera picked)
  useEffect(() => {
    if (cam.state !== "live" || !cam.streamRef.current || !cam.videoRef.current) return;
    let cancelled = false;
    const stream = cam.streamRef.current;
    const hints = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, FORMATS], [DecodeHintType.TRY_HARDER, true]]);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
    reader.decodeFromStream(stream, cam.videoRef.current, (result) => {
      if (!result) return;
      const code = result.getText();
      if (!validateBarcode(code).valid) return;
      lastRead.current = lastRead.current.code === code ? { code, n: lastRead.current.n + 1 } : { code, n: 1 };
      if (lastRead.current.n >= 2) {
        navigator.vibrate?.(60);
        controls.current?.stop();
        cam.stop();
        onDetected(code);
      }
    }).then((c) => {
      if (cancelled) { c.stop(); return; }
      controls.current = c;
      setTorch(c.switchTorch ? false : null);
    }).catch(() => undefined);
    return () => { cancelled = true; controls.current?.stop(); controls.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.state, cam.deviceId]);

  useEffect(() => { void cam.init(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateBarcode(manual);
    if (!v.valid) { setManualError(v.error); return; }
    controls.current?.stop();
    cam.stop();
    onDetected(v.digits);
  };

  return (
    <div className="space-y-4">
      <Viewfinder videoRef={cam.videoRef} wide sweeping={cam.state === "live"}>
        <CameraOverlay cam={cam} purpose="Point the camera at the barcode" />
        {cam.state === "live" && (
          <p className="absolute inset-x-0 bottom-3 text-center text-sm text-paper/90">Line the barcode up inside the frame</p>
        )}
        {torch !== null && (
          <button onClick={async () => { await controls.current?.switchTorch?.(!torch); setTorch(!torch); }}
            className="absolute right-3 top-3 rounded-[3px] bg-paper/90 px-3 py-1 text-xs font-medium text-ink">
            {torch ? "Light off" : "Light on"}
          </button>
        )}
      </Viewfinder>

      {cam.state === "live" && <CameraPicker cam={cam} />}
      <form onSubmit={submitManual} className="flex gap-2" noValidate>
        <label className="sr-only" htmlFor="manual-barcode">Barcode number</label>
        <input id="manual-barcode" inputMode="numeric" autoComplete="off" placeholder="Or type the barcode number"
          value={manual} onChange={(e) => { setManual(e.target.value); setManualError(null); }}
          className="min-w-0 flex-1 rounded-[3px] border border-rule-strong bg-sheet px-3 py-2.5 font-mono tracking-wider placeholder:font-sans placeholder:tracking-normal placeholder:text-ink-faint" />
        <button className="rounded-[3px] bg-ink px-4 py-2.5 font-medium text-paper">Look up</button>
      </form>
      {manualError && <p className="text-sm text-danger" role="alert">{manualError}</p>}
    </div>
  );
}
