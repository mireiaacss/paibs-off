import { toast } from "../components/kit";
import { t } from "../i18n";

/** Share sheet when the device has one; otherwise copy to the clipboard and say so. */
export async function shareText(title: string, text: string, url?: string) {
  try {
    if (navigator.share) { await navigator.share({ title, text, url }); return; }
  } catch (e) {
    if ((e as DOMException)?.name === "AbortError") return;   // the user closed the sheet
  }
  try {
    await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
    toast(t("comun.copiado"));
  } catch {
    toast(t("error.generico"), "danger");
  }
}
