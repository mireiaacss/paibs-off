import { cameraHelp, type useCamera } from "../lib/useCamera";
import { t } from "../i18n";

type Cam = ReturnType<typeof useCamera>;
const RETRYABLE = new Set(["waiting", "denied", "os-blocked", "in-use"]);

/** Everything shown over the viewfinder while the camera is not live, plus the camera picker. */
export function CameraOverlay({ cam, purpose }: { cam: Cam; purpose: string }) {
  if (cam.state === "live") return null;
  const help = cameraHelp(cam.state);
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-tinta p-6 text-center text-white" role="status" aria-live="polite">
      <div className="max-w-xs space-y-4">
        {cam.state === "checking" && <p>{t("camara.comprobando")}</p>}
        {cam.state === "needs-tap" && (
          <>
            <p className="font-display text-2xl font-extrabold tracking-tight">{purpose}</p>
            <p className="text-white/80">{t("camara.pedira_permiso")}</p>
            <button onClick={() => void cam.start()} className="min-h-12 rounded-2xl bg-azafran px-6 font-display text-lg font-extrabold text-tinta">{t("camara.activar")}</button>
          </>
        )}
        {cam.state === "starting" && <p>{t("camara.iniciando")}</p>}
        {help && <p className="leading-relaxed text-white/90">{help}</p>}
        {RETRYABLE.has(cam.state) && (
          <button onClick={() => void cam.start(cam.deviceId ?? undefined)} className="min-h-11 rounded-2xl border-2 border-white px-5 font-semibold">{t("comun.reintentar")}</button>
        )}
        {(cam.state === "waiting" || cam.state === "in-use") && <CameraPicker cam={cam} dark />}
      </div>
    </div>
  );
}

/** Lists cameras once their labels are known (after a first successful grant). */
export function CameraPicker({ cam, dark }: { cam: Cam; dark?: boolean }) {
  if (cam.devices.length < 2) return null;
  return (
    <label className={`flex items-center justify-center gap-2 text-sm ${dark ? "text-white" : "text-ink-soft"}`}>
      {t("camara.camara")}
      <select value={cam.deviceId ?? ""} onChange={(e) => void cam.switchDevice(e.target.value)}
        className={`min-h-11 max-w-[14rem] rounded-xl border-2 px-2 ${dark ? "border-white bg-tinta text-white" : "border-line bg-surface text-ink"}`}>
        {cam.devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || t("camara.numero", { n: i + 1 })}</option>)}
      </select>
    </label>
  );
}
