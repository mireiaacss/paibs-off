/**
 * Content for the restaurant card (feature 9) and the travel glossary (feature 10).
 * The card is written in the language of the place you are in, not the app's language, so this is
 * content rather than UI strings. Translations were written by the Ojo team (not machine-translated
 * at runtime) and are listed as needing native review in the README.
 * Wording rule: the card asks the kitchen to check; it never asks for or promises a "safe" dish.
 */
import type { Severity } from "./store";

export type CardLang = "es" | "en" | "fr" | "it" | "de" | "pt" | "ca";
export const CARD_LANGS: { id: CardLang; name: string; locale: string }[] = [
  { id: "es", name: "Español", locale: "es-ES" }, { id: "en", name: "English", locale: "en-GB" },
  { id: "fr", name: "Français", locale: "fr-FR" }, { id: "it", name: "Italiano", locale: "it-IT" },
  { id: "de", name: "Deutsch", locale: "de-DE" }, { id: "pt", name: "Português", locale: "pt-PT" },
  { id: "ca", name: "Català", locale: "ca-ES" },
];

interface CardText {
  title: string; has: (name: string) => string; severe: string; intolerance: string; also: string;
  ask: string; doubt: string; emergency: string; thanks: string;
}

export const CARD_TEXT: Record<CardLang, CardText> = {
  es: { title: "Alergia alimentaria", has: (n) => `${n} tiene alergia alimentaria a:`, severe: "reacción grave (anafilaxia)",
        intolerance: "intolerancia", also: "Evita también:",
        ask: "Por favor, compruebe que el plato no lleva estos alimentos ni ingredientes hechos con ellos, y que no ha estado en contacto con ellos (utensilios, aceite de freír, superficies).",
        doubt: "Si tiene dudas, díganoslo: preferimos pedir otra cosa.", emergency: "En caso de reacción, llamen al 112.", thanks: "Gracias." },
  en: { title: "Food allergy", has: (n) => `${n} has a food allergy to:`, severe: "severe reaction (anaphylaxis)",
        intolerance: "intolerance", also: "Also avoids:",
        ask: "Please check that the dish does not contain these foods or ingredients made from them, and has not been in contact with them (utensils, frying oil, surfaces).",
        doubt: "If you are unsure, please tell us: we would rather order something else.", emergency: "In case of a reaction, call 112.", thanks: "Thank you." },
  fr: { title: "Allergie alimentaire", has: (n) => `${n} a une allergie alimentaire à :`, severe: "réaction grave (anaphylaxie)",
        intolerance: "intolérance", also: "Évite aussi :",
        ask: "Merci de vérifier que le plat ne contient pas ces aliments ni d'ingrédients qui en sont issus, et qu'il n'a pas été en contact avec eux (ustensiles, huile de friture, surfaces).",
        doubt: "En cas de doute, dites-le-nous : nous préférons commander autre chose.", emergency: "En cas de réaction, appelez le 112.", thanks: "Merci." },
  it: { title: "Allergia alimentare", has: (n) => `${n} ha un'allergia alimentare a:`, severe: "reazione grave (anafilassi)",
        intolerance: "intolleranza", also: "Evita anche:",
        ask: "Per favore, verificate che il piatto non contenga questi alimenti né ingredienti derivati, e che non sia stato a contatto con essi (utensili, olio di frittura, superfici).",
        doubt: "In caso di dubbio, ditecelo: preferiamo ordinare altro.", emergency: "In caso di reazione, chiamate il 112.", thanks: "Grazie." },
  de: { title: "Lebensmittelallergie", has: (n) => `${n} hat eine Lebensmittelallergie gegen:`, severe: "schwere Reaktion (Anaphylaxie)",
        intolerance: "Unverträglichkeit", also: "Meidet außerdem:",
        ask: "Bitte prüfen Sie, dass das Gericht diese Lebensmittel und daraus hergestellte Zutaten nicht enthält und nicht mit ihnen in Berührung gekommen ist (Utensilien, Frittieröl, Arbeitsflächen).",
        doubt: "Im Zweifel sagen Sie es uns bitte: Wir bestellen lieber etwas anderes.", emergency: "Bei einer Reaktion rufen Sie bitte die 112 an.", thanks: "Danke." },
  pt: { title: "Alergia alimentar", has: (n) => `${n} tem alergia alimentar a:`, severe: "reação grave (anafilaxia)",
        intolerance: "intolerância", also: "Evita também:",
        ask: "Por favor, confirme que o prato não contém estes alimentos nem ingredientes feitos com eles, e que não esteve em contacto com eles (utensílios, óleo de fritura, superfícies).",
        doubt: "Em caso de dúvida, diga-nos: preferimos pedir outra coisa.", emergency: "Em caso de reação, liguem para o 112.", thanks: "Obrigado." },
  ca: { title: "Al·lèrgia alimentària", has: (n) => `${n} té al·lèrgia alimentària a:`, severe: "reacció greu (anafilaxi)",
        intolerance: "intolerància", also: "També evita:",
        ask: "Si us plau, comproveu que el plat no porta aquests aliments ni ingredients fets amb ells, i que no hi ha estat en contacte (estris, oli de fregir, superfícies).",
        doubt: "Si teniu dubtes, digueu-nos-ho: preferim demanar una altra cosa.", emergency: "En cas de reacció, truqueu al 112.", thanks: "Gràcies." },
};

/** Allergen names for the card, with everyday examples a waiter recognises. */
export const CARD_ALLERGEN: Record<string, Record<CardLang, string>> = {
  Gluten: { es: "Gluten (trigo, cebada, centeno, avena)", en: "Gluten (wheat, barley, rye, oats)", fr: "Gluten (blé, orge, seigle, avoine)",
            it: "Glutine (grano, orzo, segale, avena)", de: "Gluten (Weizen, Gerste, Roggen, Hafer)", pt: "Glúten (trigo, cevada, centeio, aveia)", ca: "Gluten (blat, ordi, sègol, civada)" },
  Crustaceans: { es: "Crustáceos (gambas, langostinos, cangrejo)", en: "Crustaceans (prawns, shrimp, crab)", fr: "Crustacés (crevettes, crabe, homard)",
                 it: "Crostacei (gamberi, granchio, scampi)", de: "Krebstiere (Garnelen, Krabben, Hummer)", pt: "Crustáceos (camarão, caranguejo, lagosta)", ca: "Crustacis (gambes, llagostins, cranc)" },
  Eggs: { es: "Huevo", en: "Egg", fr: "Œuf", it: "Uova", de: "Ei", pt: "Ovo", ca: "Ou" },
  Fish: { es: "Pescado", en: "Fish", fr: "Poisson", it: "Pesce", de: "Fisch", pt: "Peixe", ca: "Peix" },
  Peanuts: { es: "Cacahuete", en: "Peanut", fr: "Arachide (cacahuète)", it: "Arachidi", de: "Erdnüsse", pt: "Amendoim", ca: "Cacauet" },
  Soy: { es: "Soja", en: "Soy", fr: "Soja", it: "Soia", de: "Soja", pt: "Soja", ca: "Soja" },
  Milk: { es: "Leche y lácteos", en: "Milk and dairy", fr: "Lait et produits laitiers", it: "Latte e latticini", de: "Milch und Milchprodukte",
          pt: "Leite e laticínios", ca: "Llet i làctics" },
  Nuts: { es: "Frutos de cáscara (almendra, avellana, nuez, anacardo, pistacho)", en: "Tree nuts (almond, hazelnut, walnut, cashew, pistachio)",
          fr: "Fruits à coque (amande, noisette, noix, cajou, pistache)", it: "Frutta a guscio (mandorle, nocciole, noci, anacardi, pistacchi)",
          de: "Schalenfrüchte (Mandeln, Haselnüsse, Walnüsse, Cashews, Pistazien)", pt: "Frutos de casca rija (amêndoa, avelã, noz, caju, pistácio)",
          ca: "Fruits de closca (ametlla, avellana, nou, anacard, pistatxo)" },
  Celery: { es: "Apio", en: "Celery", fr: "Céleri", it: "Sedano", de: "Sellerie", pt: "Aipo", ca: "Api" },
  Mustard: { es: "Mostaza", en: "Mustard", fr: "Moutarde", it: "Senape", de: "Senf", pt: "Mostarda", ca: "Mostassa" },
  Sesame: { es: "Sésamo", en: "Sesame", fr: "Sésame", it: "Sesamo", de: "Sesam", pt: "Sésamo", ca: "Sèsam" },
  Sulphites: { es: "Sulfitos", en: "Sulphites", fr: "Sulfites", it: "Solfiti", de: "Sulfite", pt: "Sulfitos", ca: "Sulfits" },
  Lupin: { es: "Altramuz", en: "Lupin", fr: "Lupin", it: "Lupini", de: "Lupine", pt: "Tremoço", ca: "Tramussos" },
  Molluscs: { es: "Moluscos (mejillones, calamar, pulpo)", en: "Molluscs (mussels, squid, octopus)", fr: "Mollusques (moules, calmar, poulpe)",
              it: "Molluschi (cozze, calamari, polpo)", de: "Weichtiere (Muscheln, Tintenfisch)", pt: "Moluscos (mexilhão, lula, polvo)",
              ca: "Mol·luscs (musclos, calamar, pop)" },
};

export function cardSeverity(s: Severity | undefined, lang: CardLang): string {
  return s === "anaphylaxis" ? CARD_TEXT[lang].severe : s === "intolerance" ? CARD_TEXT[lang].intolerance : "";
}

/** Plain-text version of the card (share sheet and QR). */
export function cardPlainText(m: { name: string; allergens: string[]; severity: Record<string, Severity>; custom_exclusions: string[] }, lang: CardLang): string {
  const c = CARD_TEXT[lang];
  const lines = [c.title.toUpperCase(), "", c.has(m.name),
    ...m.allergens.map((a) => `• ${CARD_ALLERGEN[a]?.[lang] ?? a}${cardSeverity(m.severity[a], lang) ? ` (${cardSeverity(m.severity[a], lang)})` : ""}`)];
  if (m.custom_exclusions.length) lines.push(`${c.also} ${m.custom_exclusions.join(", ")}`);
  lines.push("", c.ask, c.doubt, c.emergency, c.thanks);
  return lines.join("\n");
}

/** Modo viaje: words to look for on labels, per language, and the usual "may contain" phrase. */
export type LabelLang = "en" | "fr" | "it" | "de" | "pt";
export const LABEL_LANGS: LabelLang[] = ["fr", "it", "de", "pt", "en"];
export const MAY_CONTAIN: Record<LabelLang, string> = {
  en: "May contain…", fr: "Peut contenir (des traces de)…", it: "Può contenere (tracce di)…", de: "Kann Spuren von … enthalten", pt: "Pode conter (vestígios de)…",
};
export const LABEL_WORDS: Record<LabelLang, Record<string, string[]>> = {
  fr: { Gluten: ["blé", "froment", "orge", "seigle", "avoine", "épeautre", "malt", "semoule"], Crustaceans: ["crustacés", "crevettes", "crabe", "homard", "langoustine"],
        Eggs: ["œuf", "jaune d'œuf", "blanc d'œuf", "lysozyme"], Fish: ["poisson", "anchois", "thon", "cabillaud"], Peanuts: ["arachide", "cacahuète"],
        Soy: ["soja", "lécithine de soja"], Milk: ["lait", "beurre", "crème", "fromage", "lactosérum", "lactose", "caséine", "yaourt"],
        Nuts: ["fruits à coque", "amande", "noisette", "noix", "cajou", "pistache"], Celery: ["céleri"], Mustard: ["moutarde"], Sesame: ["sésame"],
        Sulphites: ["sulfites", "anhydride sulfureux", "E220–E228"], Lupin: ["lupin"], Molluscs: ["mollusques", "moules", "calmar", "poulpe", "huîtres"] },
  it: { Gluten: ["frumento", "grano", "orzo", "segale", "avena", "farro", "malto", "semola"], Crustaceans: ["crostacei", "gamberi", "granchio", "scampi"],
        Eggs: ["uova", "uovo", "tuorlo", "albume"], Fish: ["pesce", "acciughe", "tonno", "merluzzo"], Peanuts: ["arachidi"], Soy: ["soia", "lecitina di soia"],
        Milk: ["latte", "burro", "panna", "formaggio", "siero di latte", "lattosio", "caseina"], Nuts: ["frutta a guscio", "mandorle", "nocciole", "noci", "anacardi", "pistacchi"],
        Celery: ["sedano"], Mustard: ["senape"], Sesame: ["sesamo"], Sulphites: ["solfiti", "anidride solforosa"], Lupin: ["lupini"],
        Molluscs: ["molluschi", "cozze", "vongole", "calamari", "polpo"] },
  de: { Gluten: ["Weizen", "Gerste", "Roggen", "Hafer", "Dinkel", "Malz", "Grieß"], Crustaceans: ["Krebstiere", "Garnelen", "Krabben", "Hummer"],
        Eggs: ["Ei", "Eier", "Eigelb", "Eiweiß", "Vollei"], Fish: ["Fisch", "Sardellen", "Thunfisch", "Lachs"], Peanuts: ["Erdnüsse"], Soy: ["Soja", "Sojalecithin"],
        Milk: ["Milch", "Butter", "Sahne", "Rahm", "Käse", "Molke", "Laktose", "Joghurt", "Quark"], Nuts: ["Schalenfrüchte", "Mandeln", "Haselnüsse", "Walnüsse", "Cashewkerne", "Pistazien"],
        Celery: ["Sellerie"], Mustard: ["Senf"], Sesame: ["Sesam"], Sulphites: ["Sulfite", "Schwefeldioxid"], Lupin: ["Lupinen"], Molluscs: ["Weichtiere", "Muscheln", "Tintenfisch"] },
  pt: { Gluten: ["trigo", "cevada", "centeio", "aveia", "espelta", "malte", "sêmola"], Crustaceans: ["crustáceos", "camarão", "caranguejo", "lagosta"],
        Eggs: ["ovo", "ovos", "gema", "clara"], Fish: ["peixe", "anchova", "atum", "bacalhau"], Peanuts: ["amendoim"], Soy: ["soja", "lecitina de soja"],
        Milk: ["leite", "manteiga", "natas", "queijo", "soro de leite", "lactose", "iogurte"], Nuts: ["frutos de casca rija", "amêndoa", "avelã", "noz", "caju", "pistácio"],
        Celery: ["aipo"], Mustard: ["mostarda"], Sesame: ["sésamo"], Sulphites: ["sulfitos", "dióxido de enxofre"], Lupin: ["tremoço"],
        Molluscs: ["moluscos", "mexilhão", "lula", "polvo", "amêijoas"] },
  en: { Gluten: ["wheat", "barley", "rye", "oats", "spelt", "malt"], Crustaceans: ["crustaceans", "prawns", "shrimp", "crab", "lobster"],
        Eggs: ["egg", "albumen", "lysozyme"], Fish: ["fish", "anchovy", "tuna", "cod"], Peanuts: ["peanuts", "groundnuts", "arachis oil"], Soy: ["soy", "soya", "soy lecithin"],
        Milk: ["milk", "butter", "cream", "cheese", "whey", "lactose", "casein", "yoghurt"], Nuts: ["almond", "hazelnut", "walnut", "cashew", "pecan", "pistachio", "macadamia"],
        Celery: ["celery", "celeriac"], Mustard: ["mustard"], Sesame: ["sesame", "tahini"], Sulphites: ["sulphites", "sulphur dioxide"], Lupin: ["lupin"],
        Molluscs: ["molluscs", "mussels", "squid", "octopus", "oysters"] },
};

// ---------- caregiver link (feature 12): the profile travels inside the link, never to a server ----------
export interface CaregiverPayload {
  v: 1; n: string; age?: number | null; al: [string, Severity | ""][]; ex: string[]; notes: string; c: [string, string][]; d: number;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function encodeCaregiver(m: { name: string; age?: number | null; allergens: string[]; severity: Record<string, Severity>; custom_exclusions: string[];
  caregiver_notes: string; contacts: { name: string; phone: string }[] }, now = Date.now()): string {
  const p: CaregiverPayload = { v: 1, n: m.name, age: m.age ?? null, al: m.allergens.map((a) => [a, m.severity[a] ?? ""]), ex: m.custom_exclusions,
    notes: m.caregiver_notes, c: m.contacts.filter((c) => c.phone.trim()).map((c) => [c.name, c.phone]), d: now };
  return `v1.${b64url(new TextEncoder().encode(JSON.stringify(p)))}`;
}

export function decodeCaregiver(s: string): CaregiverPayload | null {
  try {
    if (!s.startsWith("v1.")) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(s.slice(3)))) as CaregiverPayload;
    if (p.v !== 1 || typeof p.n !== "string" || !Array.isArray(p.al)) return null;
    return { ...p, ex: Array.isArray(p.ex) ? p.ex : [], c: Array.isArray(p.c) ? p.c : [], notes: typeof p.notes === "string" ? p.notes : "" };
  } catch { return null; }
}

/** Phone numbers in links: keep digits and a leading +. */
export const telHref = (phone: string) => `tel:${phone.trim().replace(/(?!^\+)[^\d]/g, "")}`;
