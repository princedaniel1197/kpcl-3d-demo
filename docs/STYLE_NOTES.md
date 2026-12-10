# Style notes: how the demo looks, and how the control-room software matches it

Read from `app/globals.css`, `src/ui/Demo.tsx`, `src/ui/Panels.tsx`, `src/ui/Labels.tsx` and `STORYBOARD.md` before any new UI was written. Shared values now live in `src/ui/theme.ts`; the CSS tokens stay in `app/globals.css`.

## Palette

| Token | Value | Meaning |
|---|---|---|
| `--color-sys` | `#2f6bff` | Blue means "tracked" and nothing else. Active tabs, progress, the system's own messages. |
| `--color-ok` | `#15803d` | Confirmed: a check passed, a trip closed. |
| `--color-warn` | `#d97706` (text), `#f59e0b` (chip fill) | Warning. |
| `--color-bad` | `#dc2626` | Breach. Red is only for critical alerts. |
| `--color-ink` | `#171a21` | Text on light cards. |
| `--fg`, `--fg2`, `--fg3` | `#171a21`, `#4a5262`, `#6b7384` (day) | Primary, secondary and quiet text. Night swaps them for `#f3f5f9`, `#c2c9d6`, `#8e98ab`. |
| `--card`, `--card-line`, `--hair` | white glass at 95%, hairlines at 9–12% ink | Cards and dividers. Night: navy glass `rgba(15,21,36,.93)`. |
| Sky | `#cbdbe8` → `#e6ebee` day, `#05080f` → `#0b1322` night | Page background behind the canvas. |

`:root[data-sky="night"]` flips every card token, so anything built on `.card`, `.fg2`, `.fg3`, `.hair` and `var(--hair)` follows day and night on its own.

Documents (evidence pack and debit note) are the one place the demo had no style. They use the Orianode fallback: ivory `#F5F1E8` paper, gold rule `#C9A84C`. They keep the demo's fonts (below), because the brief says to fall back only where the demo has no style.

## Type

- **Instrument Serif** (`font-serif`): headlines only. Caption titles are 34–50 px (`clamp(34px,3.5vw,50px)`), leading 1.04.
- **Inter Variable** (`font-sans`): body and UI. Caption body 16.5 px; card rows 13 px; card labels are 11 px uppercase, 0.08em tracking, `fg3`, semibold (`Label`); the kicker is 12 px uppercase, 0.09em, `text-sys`.
- **JetBrains Mono** (`.num`): truck numbers, tags, weights, times, IDs. Tabular figures.
- The overlay is scaled by `--ui` (0.85–1.7) through CSS `zoom`, so 13 px in the source reads as about 15 px on a 1080p projector. The software panel sits inside the same scaled layer and uses 13 px as its smallest body size, so it lands at 15 px or more at 1080p. Alert titles are 20 px or more.

## Components to reuse (from `src/ui/Panels.tsx`, now exported)

- `Card`: the white-glass card that slides in from the right (`x: 24 → 0`, 0.5 s).
- `Label`: small uppercase heading.
- `Row`: key on the left in `fg3`, value on the right in mono.
- `Pill`: rounded status pill in sys, ok, bad, warn or mute.
- `Step`: the ticked step list used for trip records (a spring-in tick, `!` for a warning).
- `Live`: text written to the DOM at 12 Hz without a React render.
- The segmented control: a `var(--hair)` track with `bg-sys text-white` for the selected item (`rounded-full p-1`). Used for Today / With the system and the phase switch; now also for the view switch and the software tabs.
- The alert list item in `NightPanel`: a coloured dot with a ripple, a semibold title with a mono time, and a `fg2` body.
- The chain bar: dots joined by a hairline that fills with `bg-sys`. The catch chain and the trip ribbon are drawn the same way.
- `.chip`, `.chip-sys/-bad/-warn/-ok/-quiet`: pinned labels in the scene. Used for device chips in the software too.

## Motion

- Easing `[0.22, 1, 0.36, 1]` (`ease` in Panels and Demo) for every card and caption.
- Cards: 0.5 s in, 0.25 s out. Captions: 0.55 s in. Small fades: 0.4 s.
- New alert rows: 0.45 s rise, with a blue wash that fades over 1.4 s, and a dot ripple repeated twice.
- Colour changes: 1.2–1.6 s on sky and card backgrounds.
- No per-frame React renders. Discrete changes go through `useDerived`, running numbers through `useLive`, and the scene reads the clock every frame.

## Voice

Short plain sentences. Present tense. The "Today" / "With the system" pair frames every scenario. Every number on screen is either source data or says it is sample data.
