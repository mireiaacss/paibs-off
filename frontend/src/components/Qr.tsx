import { useMemo } from "react";
import QRCode from "qrcode";

/** QR code drawn as one SVG path, generated on the device (no network). */
export function Qr({ value, size = 240, label, level = "M" }: { value: string; size?: number; label: string; level?: "L" | "M" | "Q" }) {
  const { d, n } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: level });
    const n = qr.modules.size;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { d, n: n + 8 };
  }, [value, level]);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" className="h-auto max-w-full rounded-xl bg-white">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#24122B" />
    </svg>
  );
}
