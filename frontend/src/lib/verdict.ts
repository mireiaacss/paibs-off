import type { MemberVerdict, ScanResult, Verdict } from "../types";
import { fmtList, t } from "../i18n";
import type { Key } from "../i18n/es";

export const VERDICTS: Verdict[] = ["CONTAINS", "MAY_CONTAIN", "UNCERTAIN", "NO_DETECTED_TRIGGERS"];

/** Colour block per verdict. Text colours are AA on their backgrounds. */
export const TONE: Record<Verdict, { bg: string; fg: string; tint: string; ring: string; hex: string; ink: string }> = {
  CONTAINS: { bg: "bg-tomate", fg: "text-white", tint: "bg-tomate-tint", ring: "border-tomate", hex: "#D03A1B", ink: "#FFFFFF" },
  MAY_CONTAIN: { bg: "bg-azafran", fg: "text-tinta", tint: "bg-azafran-tint", ring: "border-azafran", hex: "#F4B223", ink: "#24122B" },
  UNCERTAIN: { bg: "bg-azafran", fg: "text-tinta", tint: "bg-azafran-tint", ring: "border-azafran", hex: "#F4B223", ink: "#24122B" },
  NO_DETECTED_TRIGGERS: { bg: "bg-oliva", fg: "text-white", tint: "bg-oliva-tint", ring: "border-oliva", hex: "#3F6E42", ink: "#FFFFFF" },
};

export const verdictLabel = (v: Verdict) => t(`veredicto.${v}` as Key);
export const verdictShort = (v: Verdict) => t(`veredicto.corto.${v}` as Key);
export const allergenName = (a: string) => t(`alergeno.${a}` as Key);
export const allergenLower = (a: string) => allergenName(a).toLocaleLowerCase();

/** Words for one member: "leche y frutos de cáscara" from contains (or may-contain) lists. */
function what(m: MemberVerdict, section: "contains" | "may_contain"): string {
  const list = (section === "contains" ? m.contains : m.may_contain).map(allergenLower);
  const custom = m.custom_hits.filter((c) => c.section === section).map((c) => `«${c.term}»`);
  return fmtList([...list, ...custom]);
}

/** Big headline + subline for the verdict screen, built from per-member verdicts (never "safe"). */
export function headline(result: ScanResult, people?: MemberVerdict[]): { big: string; sub: string } {
  const members = people ?? result.verdict!.members;
  const v = { members, overall: people?.length ? worstOf(people) : result.verdict!.overall };
  const big = verdictLabel(v.overall);
  if (!members.length) return { big, sub: t("resultado.sin_familia") };
  // big families: counts instead of a list of names (the names are in «¿Quién puede comerlo?»)
  if (members.length > 4) {
    const n = (f: (x: MemberVerdict) => boolean) => members.filter(f).length;
    const total = members.length;
    // the worst news leads: «Contiene algo para 6 de 15», «Revisa antes: 2 de 15», else «Sin alérgenos detectados para 15 de 15»
    if (v.overall === "CONTAINS") return { big, sub: t("quien.hero_contiene", { n: n((m) => m.verdict === "CONTAINS"), total }) };
    if (v.overall !== "NO_DETECTED_TRIGGERS") return { big, sub: t("quien.hero_revisa", { n: n((m) => m.verdict !== "NO_DETECTED_TRIGGERS"), total }) };
    return { big, sub: t("quien.resumen", { n: total, total }) };
  }
  const parts: string[] = [];
  if (v.overall === "CONTAINS" || v.overall === "MAY_CONTAIN") {
    const section = v.overall === "CONTAINS" ? "contains" : "may_contain";
    for (const m of members.filter((m) => m.verdict === v.overall)) {
      const w = what(m, section);
      if (w) parts.push(t("resultado.para", { que: w, quien: m.name }));
    }
    return { big, sub: fmtList(parts) || t("resultado.revisa") };
  }
  if (v.overall === "UNCERTAIN") {
    const who = members.filter((m) => m.verdict === "UNCERTAIN").map((m) => m.name);
    return { big, sub: t("resultado.dudas", { quien: fmtList(who) }) };
  }
  return { big, sub: t("resultado.nada_para", { quien: fmtList(members.map((m) => m.name)) }) };
}

/** Plain sentence per member, for the per-member rows and read-aloud. */
export function memberLine(m: MemberVerdict): string {
  if (m.verdict === "CONTAINS") return t("miembro.contiene", { que: what(m, "contains") });
  if (m.verdict === "MAY_CONTAIN") return t("miembro.puede", { que: what(m, "may_contain") });
  if (m.verdict === "UNCERTAIN") {
    const al = [...new Set(m.uncertain.flatMap((u) => u.allergens))].filter((a) => m.allergens.includes(a)).map(allergenLower);
    return al.length ? t("miembro.duda_de", { que: fmtList(al) }) : t("miembro.duda");
  }
  return t("miembro.nada");
}

/** What the read-aloud voice says. */
export function speech(result: ScanResult, people?: MemberVerdict[]): string {
  const h = headline(result, people);
  const name = result.product?.found ? `${result.product.product_name}. ` : "";
  return `${name}${h.big}. ${h.sub}. ${t("voz.revisa")}`;
}

export const memberVerdictFor = (result: ScanResult, memberId: string) =>
  result.verdict?.members.find((m) => m.profile_id === memberId);

const RANK: Record<string, number> = { CONTAINS: 3, MAY_CONTAIN: 2, UNCERTAIN: 1, NO_DETECTED_TRIGGERS: 0 };
const worstOf = (vs: MemberVerdict[]) => vs.reduce((w, x) => (RANK[x.verdict] > RANK[w] ? x.verdict : w), "NO_DETECTED_TRIGGERS" as MemberVerdict["verdict"]);
