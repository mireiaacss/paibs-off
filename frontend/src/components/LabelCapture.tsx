import { useEffect, useRef } from "react";
import { useCamera } from "../lib/useCamera";
import { Viewfinder } from "./Viewfinder";
import { CameraOverlay, CameraPicker } from "./CameraOverlay";
import { t } from "../i18n";
import { Icon } from "./Icons";

/** Captures a full-resolution still of the ingredient panel, with a file/camera-roll fallback. */
export function LabelCapture({ onCapture, busy }: { onCapture: (b: Blob) => void; busy?: boolean }) {
  const cam = useCamera({ width: { ideal: 2560 }, height: { ideal: 1920 } });
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { void cam.init(); return () => cam.stop(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const shoot = () => {
    const v = cam.videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => b && onCapture(b), "image/jpeg", 0.92);
  };

  return (
    <div className="space-y-3">
      <Viewfinder videoRef={cam.videoRef} className="aspect-[3/4]">
        <CameraOverlay cam={cam} purpose={t("escanear.foto_ingredientes")} />
        {cam.state === "live" && <p className="absolute inset-x-0 top-4 text-center font-semibold text-white drop-shadow">{t("escanear.llena_marco")}</p>}
      </Viewfinder>
      {cam.state === "live" && <CameraPicker cam={cam} />}
      <div className="flex gap-2">
        <button onClick={shoot} disabled={cam.state !== "live" || busy}
          className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-tomate font-display text-lg font-extrabold text-white">
          <Icon name="camera" />{busy ? t("escanear.comprobando_foto") : t("escanear.hacer_foto")}
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={busy}
          className="min-h-14 rounded-2xl border-2 border-ink px-4 font-semibold">{t("escanear.subir")}</button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label={t("escanear.subir")}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onCapture(f); e.target.value = ""; }} />
      </div>
    </div>
  );
}
