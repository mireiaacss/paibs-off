import type { ReactNode, RefObject } from "react";

/** Camera preview with corner brackets. `wide` is the barcode slot, otherwise a label-panel frame. */
export function Viewfinder({ videoRef, wide, sweeping, children, className = "" }: {
  videoRef: RefObject<HTMLVideoElement | null>; wide?: boolean; sweeping?: boolean; children?: ReactNode; className?: string;
}) {
  const frame = wide ? "inset-x-[9%] top-[32%] bottom-[32%]" : "inset-[7%]";
  return (
    <div className={`relative w-full overflow-hidden rounded-[28px] bg-tinta ${className}`}>
      <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className={`pointer-events-none absolute ${frame}`} aria-hidden>
        {["left-0 top-0 border-l-[5px] border-t-[5px] rounded-tl-2xl", "right-0 top-0 border-r-[5px] border-t-[5px] rounded-tr-2xl",
          "left-0 bottom-0 border-l-[5px] border-b-[5px] rounded-bl-2xl", "right-0 bottom-0 border-r-[5px] border-b-[5px] rounded-br-2xl"].map((c) => (
          <span key={c} className={`absolute h-9 w-9 border-azafran ${c}`} />
        ))}
        {sweeping && <span className="sweep absolute left-3 right-3 h-[3px] rounded-full bg-tomate shadow-[0_0_14px_#D03A1B]" />}
      </div>
      {children}
    </div>
  );
}
