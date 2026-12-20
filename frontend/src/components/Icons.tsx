/* Ojo's own icon set: 24px grid, 1.8 stroke, round joins. Allergen icons are original drawings. */
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number; title?: string };

function Svg({ size = 24, title, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-label={title}
      aria-hidden={title ? undefined : true} {...rest}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export const ALLERGEN_PATHS: Record<string, React.ReactNode> = {
  Gluten: <><path d="M12 21V9" /><path d="M12 17c-2.6 0-4.2-1.6-4.2-4.2 2.6 0 4.2 1.6 4.2 4.2zM12 17c2.6 0 4.2-1.6 4.2-4.2-2.6 0-4.2 1.6-4.2 4.2zM12 12.5c-2.3 0-3.7-1.4-3.7-3.7 2.3 0 3.7 1.4 3.7 3.7zM12 12.5c2.3 0 3.7-1.4 3.7-3.7-2.3 0-3.7 1.4-3.7 3.7zM12 8.2c-1.3-1.3-1.3-3.5 0-4.8 1.3 1.3 1.3 3.5 0 4.8z" /></>,
  Crustaceans: <><path d="M17.5 5.5C12 5.5 7 8.5 7 13.5a4.5 4.5 0 004.5 4.5H15" /><path d="M15 18l2.5 2.5M12.5 18l.5 3M7 13.5H4.5M7.6 10.5L5 9" /><path d="M17.5 5.5c1.7 0 3 1.3 3 3 0 1.4-1 2.5-2.4 2.9-1.6.5-3.4.2-4.6-.9" /><circle cx="18" cy="8" r=".6" fill="currentColor" /></>,
  Eggs: <><path d="M12 3c3.6 0 7 6 7 10.5a7 7 0 01-14 0C5 9 8.4 3 12 3z" /><circle cx="12" cy="14" r="2.7" fill="currentColor" stroke="none" /></>,
  Fish: <><path d="M3.5 12c3-4 6.8-6 10.5-6 3 0 5.2 2.6 6.5 6-1.3 3.4-3.5 6-6.5 6-3.7 0-7.5-2-10.5-6z" /><path d="M3.5 12L2 8.5M3.5 12L2 15.5M13 8.5c1 1 1.5 2.2 1.5 3.5s-.5 2.5-1.5 3.5" /><circle cx="17.2" cy="11" r=".9" fill="currentColor" stroke="none" /></>,
  Peanuts: <><path d="M9 3.5c2.4 0 4 1.9 4 4 0 1.2-.6 1.8-.6 2.6s1.2 1.2 2.6 1.6c2.2.7 3.5 2.4 3.5 4.6a4.5 4.5 0 01-4.5 4.5c-2.3 0-3.7-1.4-4.3-3.4-.4-1.4-.8-2.6-1.8-2.6s-1.6.5-2.6.5A4 4 0 015 7.5c0-2.3 1.8-4 4-4z" /><path d="M8.2 8h.01M14.6 16.2h.01M11.6 17.6h.01" strokeWidth={2.6} /></>,
  Soy: <><path d="M4.5 19.5c-.8-4.3 1.5-9 6-11.8 4.4-2.8 9-2.7 9-2.7s.2 4.8-2.6 9.1c-2.9 4.4-8 6.6-12.4 5.4z" /><circle cx="9" cy="15" r="1.8" /><circle cx="12.4" cy="11.6" r="1.8" /><circle cx="15.6" cy="8.4" r="1.8" /></>,
  Milk: <><path d="M8 3h8v3l2 3v11a1 1 0 01-1 1H7a1 1 0 01-1-1V9l2-3z" /><path d="M6 9h12M9.5 13.5h5" /></>,
  Nuts: <><path d="M12 7.5c4 0 7 3 7 7s-3 6.5-7 6.5-7-2.5-7-6.5 3-7 7-7z" /><path d="M5.6 11.4c1.9-1.4 4-2 6.4-2s4.5.6 6.4 2M12 7.5V4c1.6 0 3 .6 3.6 1.7" /></>,
  Celery: <><path d="M9 21v-9.5M12 21V9M15 21v-9.5" /><path d="M9 11.5c-2.2-1-3.3-3.2-2.4-5.4 2.2.3 3.3 2.6 2.4 5.4zM15 11.5c2.2-1 3.3-3.2 2.4-5.4-2.2.3-3.3 2.6-2.4 5.4zM12 9c-1.6-1.6-1.6-4.2 0-5.8 1.6 1.6 1.6 4.2 0 5.8z" /></>,
  Mustard: <><path d="M8 9h8v10a2 2 0 01-2 2h-4a2 2 0 01-2-2z" /><path d="M9.2 9l.8-5h4l.8 5M8 14h8" /><path d="M10.5 17h.01M13.5 17.5h.01M12 18.8h.01" strokeWidth={2.4} /></>,
  Sesame: <><path d="M8 4c2 2 2 5.2 0 7.2C6 9.2 6 6 8 4zM16.5 6.5c2 2 2 5.2 0 7.2-2-2-2-5.2 0-7.2zM10.5 12.8c2 2 2 5.2 0 7.2-2-2-2-5.2 0-7.2z" /></>,
  Sulphites: <><path d="M7 3h10c0 5.3-2.2 8.5-5 8.5S7 8.3 7 3z" /><path d="M12 11.5V20M8.5 20.5h7M8 6.5h8" /></>,
  Lupin: <><path d="M12 21V8" /><path d="M12 8c-1.8 0-3-1.3-3-3 1.8 0 3 1.3 3 3zm0 0c1.8 0 3-1.3 3-3-1.8 0-3 1.3-3 3zM12 12c-1.8 0-3-1.3-3-3 1.8 0 3 1.3 3 3zm0 0c1.8 0 3-1.3 3-3-1.8 0-3 1.3-3 3z" /><path d="M12 17.5l-4.5 1.5M12 17.5l4.5 1.5M12 17.5l-3 3.3M12 17.5l3 3.3" /></>,
  Molluscs: <><path d="M3.5 15c0-5 3.8-9 8.5-9s8.5 4 8.5 9z" /><path d="M3.5 15h17M12 6v9M8 7.3l2 7.7M16 7.3l-2 7.7M9.5 15l2.5 3.5 2.5-3.5" /></>,
};

export function AllergenIcon({ allergen, ...p }: P & { allergen: string }) {
  return <Svg {...p}>{ALLERGEN_PATHS[allergen] ?? <circle cx="12" cy="12" r="7" />}</Svg>;
}

const UI: Record<string, React.ReactNode> = {
  home: <path d="M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />,
  explore: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  scan: <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8 9v6M11 9v6M14 9v6M17 9v6" />,
  basket: <path d="M3 9.5h18l-2 9.7a1 1 0 01-1 .8H6a1 1 0 01-1-.8zM8 9.5l3-5.5M16 9.5l-3-5.5M9 13.5v3M15 13.5v3M12 13.5v3" />,
  family: <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0112 0M16.5 5.5a2.5 2.5 0 110 5M21 20a5 5 0 00-3.5-4.8" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  speaker: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" /></>,
  share: <><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8" /><path d="M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7" /></>,
  bookmark: <path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" />,
  bookmarkFill: <path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" fill="currentColor" />,
  history: <><path d="M3.5 12a8.5 8.5 0 102.5-6L3.5 8.5" /><path d="M3.5 4v4.5H8M12 7.5V12l3 2" /></>,
  compare: <><rect x="3" y="4" width="7.5" height="16" rx="1.5" /><rect x="13.5" y="4" width="7.5" height="16" rx="1.5" /><path d="M6.75 9h.01M17.25 9h.01" strokeWidth={2.6} /></>,
  alert: <path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.2h.01" />,
  bell: <><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 004 0" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></>,
  camera: <><path d="M4 8h3l1.8-2.5h6.4L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  keyboard: <><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10" strokeWidth={2} /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />,
  phone: <path d="M5 4h3.5l1.5 4.5-2 1.5a11 11 0 006 6l1.5-2 4.5 1.5V19a1.5 1.5 0 01-1.6 1.5A16 16 0 013.5 5.6 1.5 1.5 0 015 4z" />,
  qr: <><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1" /><rect x="14" y="3.5" width="6.5" height="6.5" rx="1" /><rect x="3.5" y="14" width="6.5" height="6.5" rx="1" /><path d="M14 14h2.5v2.5M20.5 14v6.5H17M14 18.5v2" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M6 10h6M6 14h9" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9z" /></>,
  recipe: <><path d="M5 4.5h11.5a2 2 0 012 2V20H7a2 2 0 01-2-2z" /><path d="M5 18a2 2 0 012-2h11.5M9 8.5h6M9 11.5h4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z" />,
  lupa: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21M8 10.5h5M10.5 8v5" /></>,
  filter: <path d="M4 5.5h16l-6.2 7.3v5.7l-3.6 1.8v-7.5z" />,
  refresh: <><path d="M20 11a8 8 0 00-14.3-4.6L4 8.5" /><path d="M4 4v4.5h4.5M4 13a8 8 0 0014.3 4.6L20 15.5" /><path d="M20 20v-4.5h-4.5" /></>,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8h.01" /></>,
  chef: <><path d="M7 14.5V20h10v-5.5M7 14.5a4 4 0 01-.8-7.9 5 5 0 019.6-.2 4 4 0 011.2 8.1z" /><path d="M7 17h10" /></>,
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.3 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z" />,
  shield: <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z" />,
  edit: <path d="M4 20h4l10.5-10.5a2.8 2.8 0 00-4-4L4 16zM13.5 6.5l4 4" />,
  print: <><path d="M7 8V3.5h10V8M7 17H4.5a1 1 0 01-1-1v-6.5A1.5 1.5 0 015 8h14a1.5 1.5 0 011.5 1.5V16a1 1 0 01-1 1H17" /><rect x="7" y="13.5" width="10" height="7" rx="1" /></>,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  pantry: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="M4 10h16M4 15.5h16M8 6.8h2M8 12.8h2M8 18.2h2" /></>,
};
export type IconName = keyof typeof UI;
export function Icon({ name, ...p }: P & { name: IconName }) {
  return <Svg {...p}>{UI[name]}</Svg>;
}

/** The Ojo mark: an eye drawn as a price tag (the dot top right is the tag's hole). */
export function Logo({ size = 32, ...p }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden {...p}>
      <path d="M3 16c3.5-6 8-9 13-9s9.5 3 13 9c-3.5 6-8 9-13 9S6.5 22 3 16z" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinejoin="round" />
      <circle cx="16" cy="16" r="4.8" fill="currentColor" />
      <circle cx="26.3" cy="9.4" r="2.3" fill="currentColor" />
    </svg>
  );
}
