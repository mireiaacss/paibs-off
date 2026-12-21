import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { useCamera } from "../lib/useCamera";
import { CameraOverlay, CameraPicker } from "./CameraOverlay";
import { validateBarcode } from "../lib/barcode";
import { Viewfinder } from "./Viewfinder";
import { t } from "../i18n";
import { Icon } from "./Icons";

const FORMATS = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E];
export const barcodeError = (code: string | null) =>
  code === "empty" ? t("escanear.error_vacio") : code === "length" ? t("escanear.error_longitud") : t("escanear.error_digito");

/**
 * Live EAN-13 / EAN-8 / UPC-A / UPC-E reader. A code is accepted after two identical, checksum-valid reads.
 * `continuous` keeps the camera on (shopping mode) and ignores the same code for 4 s.
 */
export function BarcodeScanner({ onDetected, continuous = false, className = "aspect-[3/4]" }: {
  onDetected: (code: string) => void; continuous?: boolean; className?: string;
}) {
  const cam = useCamera({ width: { ideal: 1280 }, height: { ideal: 720 } });
  const controls = useRef<IScannerControls | null>(null);
  const lastRead = useRef<{ code: string; n: number }>({ code: "", n: 0 });
  const lastAccepted = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const cb = useRef(onDetected);
  cb.current = onDetected;
  const [torch, setTorch] = useState<boolean | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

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
      if (lastRead.current.n < 2) return;
      if (continuous) {
        const now = Date.now();
        if (lastAccepted.current.code === code && now - lastAccepted.current.at < 4000) return;
        lastAccepted.current = { code, at: now };
        lastRead.current = { code: "", n: 0 };
        cb.current(code);
        return;
      }
      controls.current?.stop();
      cam.stop();
      cb.current(code);
    }).then((c) => {
      if (cancelled) { c.stop(); return; }
      controls.current = c;
      setTorch(c.switchTorch ? false : null);
    }).catch(() => undefined);
    return () => { cancelled = true; controls.current?.stop(); controls.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.state, cam.deviceId]);

  useEffect(() => { void cam.init(); return () => cam.stop(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateBarcode(manual);
    if (!v.valid) { setManualError(barcodeError(v.error)); return; }
    if (!continuous) { controls.current?.stop(); cam.stop(); }
    setManual("");
    cb.current(v.digits);
  };

  return (
    <div className="space-y-3">
      <Viewfinder videoRef={cam.videoRef} wide sweeping={cam.state === "live"} className={className}>
        <CameraOverlay cam={cam} purpose={t("escanear.apunta_codigo")} />
        {cam.state === "live" && (
          <p className="absolute inset-x-0 bottom-4 text-center font-semibold text-white drop-shadow">{t("escanear.encuadra")}</p>
        )}
        {torch !== null && (
          <button onClick={async () => { await controls.current?.switchTorch?.(!torch); setTorch(!torch); }}
            className="absolute right-3 top-3 min-h-11 rounded-full bg-white/90 px-4 text-sm font-semibold text-tinta">
            {torch ? t("escanear.luz_off") : t("escanear.luz_on")}
          </button>
        )}
      </Viewfinder>
      {cam.state === "live" && <CameraPicker cam={cam} />}
      <form onSubmit={submitManual} className="flex gap-2" noValidate>
        <label className="sr-only" htmlFor="manual-barcode">{t("escanear.numero_codigo")}</label>
        <input id="manual-barcode" inputMode="numeric" autoComplete="off" placeholder={t("escanear.escribe_codigo")}
          value={manual} onChange={(e) => { setManual(e.target.value); setManualError(null); }}
          className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 font-mono tracking-wider placeholder:font-sans placeholder:tracking-normal placeholder:text-ink-soft" />
        <button aria-label={t("escanear.buscar")} className="inline-grid min-h-12 min-w-12 place-items-center rounded-2xl bg-tinta px-4 font-display font-extrabold text-white dark:bg-azafran dark:text-tinta">
          <Icon name="next" />
        </button>
      </form>
      {manualError && <p className="font-semibold text-tomate" role="alert">{manualError}</p>}
    </div>
  );
}
