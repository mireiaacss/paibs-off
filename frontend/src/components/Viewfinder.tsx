import type { ReactNode, RefObject } from "react";

/** Camera preview with corner brackets. `wide` is the barcode slot, otherwise a label-panel frame. */
export function Viewfinder({ videoRef, wide, sweeping, children }: {
  videoRef: RefObject<HTMLVideoElement | null>; wide?: boolean; sweeping?: boolean; children?: ReactNode;
}) {
  const frame = wide ? "inset-x-[10%] top-[30%] bottom-[30%]" : "inset-[7%]";
  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[3px] border border-ink bg-ink sm:aspect-[4/3]">
      <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className={`pointer-events-none absolute ${frame}`} aria-hidden>
        {["left-0 top-0 border-l-4 border-t-4", "right-0 top-0 border-r-4 border-t-4", "left-0 bottom-0 border-l-4 border-b-4",
          "right-0 bottom-0 border-r-4 border-b-4"].map((c) => (
          <span key={c} className={`absolute h-7 w-7 border-paper ${c}`} />
        ))}
        {sweeping && <span className="sweep absolute left-2 right-2 h-[2px] bg-danger shadow-[0_0_8px_#D9381E]" />}
      </div>
      {children}
    </div>
  );
}
