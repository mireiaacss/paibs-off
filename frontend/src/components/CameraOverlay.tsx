import { cameraHelp, type useCamera } from "../lib/useCamera";

type Cam = ReturnType<typeof useCamera>;
const RETRYABLE = new Set(["waiting", "denied", "os-blocked", "in-use"]);

/** Everything shown over the viewfinder while the camera is not live, plus the camera picker. */
export function CameraOverlay({ cam, purpose }: { cam: Cam; purpose: string }) {
  if (cam.state === "live") return null;
  const help = cameraHelp(cam.state);
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-ink p-6 text-center text-paper" role="status" aria-live="polite">
      <div className="max-w-xs space-y-3">
        {cam.state === "checking" && <p className="text-sm">Checking camera access…</p>}
        {cam.state === "needs-tap" && (
          <>
            <p className="text-sm">{purpose}. Your browser will ask for permission to use the camera.</p>
            <button onClick={() => void cam.start()} className="rounded-[3px] bg-paper px-5 py-2.5 font-medium text-ink">Turn on camera</button>
          </>
        )}
        {cam.state === "starting" && <p className="text-sm">Starting camera… If your browser asks, choose Allow.</p>}
        {help && <p className="text-sm leading-relaxed">{help}</p>}
        {RETRYABLE.has(cam.state) && (
          <button onClick={() => void cam.start(cam.deviceId ?? undefined)} className="rounded-[3px] border border-paper px-4 py-2 text-sm">Try again</button>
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
    <label className={`flex items-center justify-center gap-2 text-xs ${dark ? "text-paper" : "text-ink-soft"}`}>
      Camera
      <select value={cam.deviceId ?? ""} onChange={(e) => void cam.switchDevice(e.target.value)}
        className={`max-w-[14rem] rounded-[3px] border px-2 py-1 ${dark ? "border-paper bg-ink text-paper" : "border-rule-strong bg-sheet text-ink"}`}>
        {cam.devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
      </select>
    </label>
  );
}
