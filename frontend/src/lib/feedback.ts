/** Haptics, sounds and read-aloud: all free browser APIs, all optional, all silent if unsupported. */
import type { Verdict } from "../types";
import { getState } from "./store";
import { locale } from "../i18n";

export function haptic(v: Verdict | "tap") {
  if (!getState().settings.haptics || !("vibrate" in navigator)) return;
  const pattern = v === "CONTAINS" ? [90, 60, 90, 60, 160] : v === "MAY_CONTAIN" || v === "UNCERTAIN" ? [70, 50, 70] : v === "tap" ? [12] : [30];
  try { navigator.vibrate(pattern); } catch { /* ignore */ }
}

let ctx: AudioContext | null = null;
/** Two short low tones for CONTIENE, one soft tone for "added". Generated, no audio files. */
export function sound(kind: "contains" | "caution" | "ok") {
  if (!getState().settings.sound) return;
  try {
    ctx ??= new AudioContext();
    const notes = kind === "contains" ? [[330, 0], [247, 0.18]] : kind === "caution" ? [[440, 0]] : [[660, 0], [880, 0.09]];
    for (const [f, at] of notes) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = kind === "contains" ? "square" : "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(kind === "contains" ? 0.12 : 0.08, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.16);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.18);
    }
  } catch { /* ignore */ }
}

export const canSpeak = () => "speechSynthesis" in window;
/** Read aloud with the device's own voices (no network). `lang` lets the restaurant card speak French, German… */
export function speak(text: string, lang = locale(), onEnd?: () => void) {
  if (!canSpeak()) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-").startsWith(lang.slice(0, 2)));
  if (voice) u.voice = voice;
  u.rate = 0.98;
  speechSynthesis.speak(u);
  return true;
}
export const stopSpeaking = () => canSpeak() && speechSynthesis.cancel();

export function verdictFeedback(v: Verdict) {
  haptic(v);
  if (v === "CONTAINS") sound("contains");
  else if (v === "MAY_CONTAIN" || v === "UNCERTAIN") sound("caution");
}
