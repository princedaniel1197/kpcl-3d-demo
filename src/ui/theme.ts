/**
 * Shared look of the overlay UI, in one place. The CSS tokens (`--color-sys`, `--fg2`, `.card`...) live in
 * app/globals.css; this file holds the same values for code that needs them in JavaScript (SVG strokes,
 * canvas drawing, motion settings). See docs/STYLE_NOTES.md.
 */
export const COLOR = {
  sys: "#2f6bff", // tracked
  ok: "#15803d", // confirmed
  warn: "#d97706", // warning (text)
  warnFill: "#f59e0b", // warning (chip fill)
  bad: "#dc2626", // breach, critical only
  ink: "#171a21",
  fg2: "#4a5262",
  fg3: "#6b7384",
  mute: "#9aa1ad",
  // document views (evidence pack, debit note): the Orianode fallback, used only where the demo had no style
  ivory: "#F5F1E8",
  gold: "#C9A84C",
} as const;

/** Card and caption easing, shared by every motion in the overlay. */
export const EASE = [0.22, 1, 0.36, 1] as const;
export const DUR = { card: 0.5, cardOut: 0.25, caption: 0.55, fade: 0.4, wash: 1.4 } as const;

export type Tone = "sys" | "ok" | "warn" | "bad" | "mute";
export const TONE_TEXT: Record<Tone, string> = { sys: "text-sys", ok: "text-ok", warn: "text-warn", bad: "text-bad", mute: "fg3" };
export const TONE_DOT: Record<Tone, string> = { sys: "bg-sys", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", mute: "bg-[var(--fg3)]" };
