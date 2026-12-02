import { useEffect, useRef } from "react";
import { useCamera } from "../lib/useCamera";
import { Viewfinder } from "./Viewfinder";
import { CameraOverlay, CameraPicker } from "./CameraOverlay";

/** Captures a full-resolution still of the ingredient panel, with a file/camera-roll fallback. */
export function LabelCapture({ onCapture, busy }: { onCapture: (b: Blob) => void; busy?: boolean }) {
  const cam = useCamera({ width: { ideal: 2560 }, height: { ideal: 1920 } });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void cam.init(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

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
    <div className="space-y-4">
      <Viewfinder videoRef={cam.videoRef}>
        <CameraOverlay cam={cam} purpose="Photograph the ingredient list" />
        {cam.state === "live" && (
          <p className="absolute inset-x-0 top-3 text-center text-sm text-paper/90">Fill the frame with the ingredient list</p>
        )}
      </Viewfinder>
      {cam.state === "live" && <CameraPicker cam={cam} />}
      <div className="flex gap-2">
        <button onClick={shoot} disabled={cam.state !== "live" || busy}
          className="flex-1 rounded-[3px] bg-ink py-3 font-medium text-paper">
          {busy ? "Checking photo…" : "Take photo"}
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={busy}
          className="rounded-[3px] border border-ink px-4 py-3 font-medium">Upload</button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onCapture(f); e.target.value = ""; }} />
      </div>
    </div>
  );
}
