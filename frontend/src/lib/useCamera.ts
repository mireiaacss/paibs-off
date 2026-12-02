import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Camera access via navigator.mediaDevices.getUserMedia.
 *
 * Browsers differ in how they show the permission prompt. Some turn a prompt that was not
 * triggered by a tap into a small icon in the address bar, so the request can wait unseen. That is why:
 *   - the camera starts from a "Turn on camera" tap, unless permission was already granted;
 *   - a watchdog switches the UI to "waiting for permission" with instructions after a few seconds;
 *   - every failure has a specific message saying how to fix it;
 *   - the user can pick another camera (e.g. a Mac's built-in one when Continuity Camera hangs).
 */
export type CameraState =
  | "checking"          // working out whether we may auto-start
  | "needs-tap"         // permission not yet granted: show the "Turn on camera" button
  | "starting"          // getUserMedia called
  | "waiting"           // still no answer after WATCHDOG_MS: prompt hidden, or the device is hanging
  | "live"
  | "denied"            // the site was refused permission
  | "os-blocked"        // the operating system blocks the browser from the camera
  | "in-use"            // another app holds the camera, or the device failed to start
  | "no-camera"
  | "insecure"          // http:// on a non-localhost address
  | "unsupported";

const WATCHDOG_MS = 5000;
const GRANTED_KEY = "labelcheck.cameraGranted";

export function cameraHelp(state: CameraState): string {
  const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
  switch (state) {
    case "waiting":
      return "Still waiting for the camera. Your browser may be showing the permission request as a small camera icon in or next to the address bar: open it and choose Allow. If you already allowed it, the camera may be stuck, so try another camera below.";
    case "denied":
      return "Camera access was refused for this site. Click the site icon at the left of the address bar, set Camera to Allow, then try again.";
    case "os-blocked":
      return isMac
        ? "Your Mac is blocking this browser from the camera. Open System Settings › Privacy & Security › Camera, switch your browser on, restart the browser, then try again."
        : "Your operating system is blocking this browser from the camera. Allow camera access for the browser in the system settings, then try again.";
    case "in-use":
      return "The camera couldn't start. Close other apps that may be using it (video calls, Photo Booth), or pick another camera below.";
    case "no-camera":
      return "No camera was found. Upload a photo or type the barcode instead.";
    case "insecure":
      return `Browsers only allow the camera on secure pages. This page is ${location.origin}. On this computer open http://localhost:${location.port || 80}; on a phone, start the app with HTTPS=1 npm run dev -- --host and open the https:// address.`;
    case "unsupported":
      return "This browser doesn't support camera access. Upload a photo or type the barcode instead.";
    default:
      return "";
  }
}

export function useCamera(constraints: MediaTrackConstraints) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const gen = useRef(0); // bumps on stop: a getUserMedia call that resolves late is discarded
  const [state, setState] = useState<CameraState>("checking");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  const release = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const stop = useCallback(() => {
    gen.current += 1;
    release();
  }, []);

  const start = useCallback(async (pickDevice?: string) => {
    if (!window.isSecureContext) { setState("insecure"); return null; }
    if (!navigator.mediaDevices?.getUserMedia) { setState("unsupported"); return null; }
    release();
    const myGen = ++gen.current;
    setState("starting");
    const watchdog = window.setTimeout(() => { if (gen.current === myGen) setState("waiting"); }, WATCHDOG_MS);
    const video: MediaTrackConstraints = pickDevice
      ? { ...constraints, deviceId: { exact: pickDevice } }
      : { ...constraints, facingMode: { ideal: "environment" } };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      if (myGen !== gen.current) { stream.getTracks().forEach((t) => t.stop()); return null; }
      streamRef.current = stream;
      localStorage.setItem(GRANTED_KEY, "1");
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      }
      setDeviceId(stream.getVideoTracks()[0]?.getSettings().deviceId ?? null);
      // Device labels are only available after permission is granted
      navigator.mediaDevices.enumerateDevices()
        .then((all) => setDevices(all.filter((d) => d.kind === "videoinput")))
        .catch(() => undefined);
      setState("live");
      return stream;
    } catch (e) {
      if (myGen !== gen.current) return null;
      const err = e as DOMException;
      const name = err?.name ?? "";
      console.warn(`[camera] getUserMedia failed: ${name}: ${err?.message}`);
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        localStorage.removeItem(GRANTED_KEY);
        setState(/system/i.test(err.message) ? "os-blocked" : "denied");
      } else if (name === "SecurityError") setState("insecure");
      else if (name === "NotFoundError" || name === "DevicesNotFoundError") setState("no-camera");
      else if (name === "OverconstrainedError" && pickDevice) setState("in-use");
      else if (name === "OverconstrainedError") setState("no-camera");
      else setState("in-use"); // NotReadableError, TrackStartError, AbortError
      return null;
    } finally {
      window.clearTimeout(watchdog);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Auto-start only when permission is already granted; otherwise wait for a tap. */
  const init = useCallback(async () => {
    if (!window.isSecureContext) { setState("insecure"); return null; }
    if (!navigator.mediaDevices?.getUserMedia) { setState("unsupported"); return null; }
    let granted = localStorage.getItem(GRANTED_KEY) === "1";
    try {
      const status = await navigator.permissions?.query({ name: "camera" as PermissionName });
      if (status) granted = status.state === "granted";
      if (status?.state === "denied") { setState("denied"); return null; }
    } catch { /* Firefox and older Safari can't query camera permission */ }
    if (granted) return start();
    setState("needs-tap");
    return null;
  }, [start]);

  // deviceId is updated by start() once the new stream is live. Changing it earlier would re-run
  // the barcode decoder on the old stream, and zxing's stop() ends a stream's tracks.
  const switchDevice = useCallback((id: string) => start(id), [start]);

  useEffect(() => stop, [stop]);
  return { videoRef, streamRef, state, devices, deviceId, init, start, stop, switchDevice };
}
