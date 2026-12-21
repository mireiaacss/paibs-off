/* Original flat illustrations for empty states, onboarding and the splash. Palette = theme colours. */
const T = "#24122B", TOM = "#D03A1B", AZ = "#F4B223", OL = "#3F6E42", LI = "#E5DCEC", W = "#FFFFFF";

export function ArtBasket() {
  return (
    <svg viewBox="0 0 200 160" aria-hidden>
      <ellipse cx="100" cy="146" rx="70" ry="8" fill={LI} />
      <path d="M40 70h120l-12 66a6 6 0 01-6 5H58a6 6 0 01-6-5z" fill={AZ} stroke={T} strokeWidth="4" strokeLinejoin="round" />
      <path d="M70 70l22-40M130 70l-22-40" stroke={T} strokeWidth="5" strokeLinecap="round" />
      <path d="M66 92v30M88 92v30M112 92v30M134 92v30" stroke={T} strokeWidth="4" strokeLinecap="round" opacity=".35" />
      <circle cx="150" cy="40" r="16" fill={TOM} stroke={T} strokeWidth="4" /><path d="M150 24c4-6 10-7 14-5" stroke={OL} strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function ArtHistory() {
  return (
    <svg viewBox="0 0 200 160" aria-hidden>
      <ellipse cx="100" cy="146" rx="70" ry="8" fill={LI} />
      <rect x="46" y="22" width="86" height="112" rx="10" fill={W} stroke={T} strokeWidth="4" />
      <path d="M62 48h54M62 64h44M62 80h50M62 96h30" stroke={T} strokeWidth="5" strokeLinecap="round" opacity=".3" />
      <circle cx="128" cy="96" r="28" fill={AZ} stroke={T} strokeWidth="4" fillOpacity=".9" />
      <path d="M148 116l22 22" stroke={T} strokeWidth="9" strokeLinecap="round" />
      <path d="M114 96c5-8 10-12 14-12s9 4 14 12c-5 8-10 12-14 12s-9-4-14-12z" fill={W} stroke={T} strokeWidth="3" /><circle cx="128" cy="96" r="4" fill={T} />
    </svg>
  );
}

export function ArtPantry() {
  return (
    <svg viewBox="0 0 200 160" aria-hidden>
      <ellipse cx="100" cy="148" rx="74" ry="7" fill={LI} />
      <rect x="34" y="16" width="132" height="128" rx="10" fill={W} stroke={T} strokeWidth="4" />
      <path d="M34 60h132M34 104h132" stroke={T} strokeWidth="4" />
      <rect x="48" y="28" width="22" height="32" rx="4" fill={TOM} stroke={T} strokeWidth="3" />
      <rect x="78" y="36" width="28" height="24" rx="4" fill={AZ} stroke={T} strokeWidth="3" />
      <rect x="114" y="24" width="18" height="36" rx="4" fill={OL} stroke={T} strokeWidth="3" />
      <circle cx="62" cy="90" r="12" fill={AZ} stroke={T} strokeWidth="3" />
      <rect x="86" y="74" width="40" height="30" rx="6" fill={LI} stroke={T} strokeWidth="3" strokeDasharray="6 5" />
    </svg>
  );
}

export function ArtFamily() {
  return (
    <svg viewBox="0 0 220 170" aria-hidden>
      <ellipse cx="110" cy="156" rx="88" ry="8" fill={LI} />
      <circle cx="70" cy="62" r="24" fill="#C2410C" stroke={T} strokeWidth="4" />
      <path d="M30 150c0-26 18-46 40-46s40 20 40 46" fill="#C2410C" stroke={T} strokeWidth="4" />
      <circle cx="150" cy="78" r="19" fill="#1D6A96" stroke={T} strokeWidth="4" />
      <path d="M118 150c0-22 14-38 32-38s32 16 32 38" fill="#1D6A96" stroke={T} strokeWidth="4" />
      <rect x="96" y="14" width="56" height="34" rx="8" fill={AZ} stroke={T} strokeWidth="4" transform="rotate(-8 124 31)" />
      <path d="M106 30c4-6 9-9 14-9s10 3 14 9c-4 6-9 9-14 9s-10-3-14-9z" fill={W} stroke={T} strokeWidth="3" transform="rotate(-8 124 31)" />
      <circle cx="120" cy="30" r="3.5" fill={T} transform="rotate(-8 124 31)" />
    </svg>
  );
}

export function ArtLabel() {
  return (
    <svg viewBox="0 0 220 170" aria-hidden>
      <ellipse cx="110" cy="158" rx="80" ry="7" fill={LI} />
      <rect x="44" y="18" width="110" height="132" rx="12" fill={W} stroke={T} strokeWidth="4" />
      <path d="M60 44h78M60 60h60M60 76h70M60 92h44M60 108h66" stroke={T} strokeWidth="5" strokeLinecap="round" opacity=".25" />
      <rect x="56" y="68" width="52" height="16" rx="5" fill={TOM} opacity=".9" />
      <rect x="56" y="100" width="40" height="16" rx="5" fill={AZ} />
      <circle cx="160" cy="60" r="30" fill={T} />
      <path d="M140 60c6-9 13-14 20-14s14 5 20 14c-6 9-13 14-20 14s-14-5-20-14z" fill="none" stroke={W} strokeWidth="4" strokeLinejoin="round" />
      <circle cx="160" cy="60" r="5.5" fill={AZ} />
    </svg>
  );
}

export function ArtAlerts() {
  return (
    <svg viewBox="0 0 200 160" aria-hidden>
      <ellipse cx="100" cy="146" rx="66" ry="8" fill={LI} />
      <path d="M100 22l62 108H38z" fill={AZ} stroke={T} strokeWidth="5" strokeLinejoin="round" />
      <path d="M100 62v36" stroke={T} strokeWidth="9" strokeLinecap="round" /><circle cx="100" cy="114" r="6" fill={T} />
    </svg>
  );
}

export function ArtExplore() {
  return (
    <svg viewBox="0 0 220 160" aria-hidden>
      <ellipse cx="110" cy="148" rx="86" ry="7" fill={LI} />
      <path d="M26 64h168v76a6 6 0 01-6 6H32a6 6 0 01-6-6z" fill={W} stroke={T} strokeWidth="4" />
      <path d="M20 64l14-34h152l14 34z" fill={TOM} stroke={T} strokeWidth="4" strokeLinejoin="round" />
      <path d="M48 30l-6 34M76 30l-3 34M104 30v34M132 30l3 34M160 30l6 34" stroke={W} strokeWidth="6" opacity=".9" />
      <circle cx="62" cy="104" r="16" fill={AZ} stroke={T} strokeWidth="3" />
      <rect x="92" y="88" width="30" height="34" rx="5" fill={OL} stroke={T} strokeWidth="3" />
      <path d="M140 122c4-24 14-34 28-34" stroke={T} strokeWidth="3" fill="none" /><circle cx="168" cy="88" r="10" fill={TOM} stroke={T} strokeWidth="3" />
    </svg>
  );
}
