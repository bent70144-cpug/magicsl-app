# Vellum Design System — Implementation Map

This repository implements the **Vellum** design system, version 0.2.1
("Studio Pop, Editorial Calm"). This file maps the system's source-of-truth
files to their locations in this codebase and records the hard rules that
every change must obey.

## Sources of truth

| Concern | File |
| --- | --- |
| Product UI tokens | `src/app/globals.css` (`@theme inline` + `:root` + `[data-theme="dark"]`) |
| Fonts | `src/app/layout.tsx` (next/font) + fallback `@font-face` in `src/app/globals.css` |
| Slide tokens | `src/lib/types.ts` (`SLIDE_THEMES` — solid `#RRGGBB`, never CSS variables) |
| Chart palettes | `src/lib/palette.ts` (`LIGHT_PALETTE` / `DARK_PALETTE` / `LIME_PALETTE`) |
| Contrast evidence | `docs/COLOR_REPORT.md` (regenerate with `node scripts/contrast.mjs`) |
| Branded primitives | `src/components/vellum/ui.tsx` |
| App primitives | `src/components/app/app-primitives.tsx`, `src/components/app/status-badge.tsx` |

## Locked brand palette

| Brand | Hex | Role |
| --- | --- | --- |
| Mist | `#E0E3EA` | Light canvas, dark primary ink |
| Lilac | `#E4CFFD` | Decorative tint, generating state, offline banner |
| Ink | `#211C18` | Light primary ink, dark canvas, text on lime |
| Outline Black | `#000001` | Dark-mode hard shadow, text on coral fills |
| Coral | `#F04137` | Destructive / error fill |
| Lime | `#B2DD04` (light) / `#B4DC3C` (dark) | Primary CTA fill, highlight |

## Hard rules

1. **Two surfaces.** Product UI uses CSS variables in `globals.css`; slide
   output uses solid hex in `src/lib/types.ts`. Never mix.
2. **Dark mode is `data-theme="dark"`** on `<html>` (next-themes
   `attribute="data-theme"`), not `.dark`.
3. **Lime is a fill only** with `text-ink-absolute` (`#211C18`) — 10.64:1.
   Never lime text or thin borders on light surfaces (1.23:1).
4. **Coral is never body text on light surfaces** (2.96:1). Error text uses
   `text-signal-text`; text on coral fills uses `#000001` (5.51:1).
5. **Tint surfaces always carry `text-ink-absolute`**, not `text-ink`
   (which flips to near-invisible Mist in dark mode).
6. **Signature elevation:** 2px `border-ink` + `.hard-shadow-1..4`
   (2/4/6/8px offset, zero blur) + `.press-lift`. Never blurred shadows.
7. **Reach for `@/components/vellum/ui` first** (`VButton`, `VLinkButton`,
   `VAnchorButton`, `Chip`, `Sparkle`, `CoralDot`, `SectionHead`, `Reveal`).
8. **Reduced motion:** every animation obeys both
   `prefers-reduced-motion: reduce` and `[data-motion="reduced"]`.
9. **Interactive boundaries** use `border-line-strong` (>= 3:1), never
   `border-line`.
10. **Fonts:** `"Arizona Flare"` and `"Rom"` stay first in the display/sans
    stacks (licensed precedence). Shipped faces: Bricolage Grotesque
    Variable (display, opsz 96/24), Plus Jakarta Sans Variable (UI),
    Space Mono (mono). `.nums` on all counters, credits and timestamps.

## The six slide design systems (`SLIDE_THEMES`)

| ID | Label | BG | Accent | Mode |
| --- | --- | --- | --- | --- |
| `studioMist` | Studio Mist | `#F1F2F6` | `#B2DD04` | light |
| `inkNight` | Ink Night | `#211C18` | `#B2DD04` | dark |
| `lilacEditorial` | Lilac Editorial | `#E4CFFD` | `#B2DD04` | light |
| `limeSignal` | Lime Signal | `#B2DD04` | `#211C18` | light |
| `corporateGraphite` | Corporate Graphite | `#E9EBF0` | `#B2DD04` | light |
| `academicPaper` | Academic Paper | `#F1F2F6` | `#B2DD04` | light |

Export font faces per system: `display: serif` renders Georgia headlines,
`sans` renders Arial (`pptx.theme` in `src/lib/exports/pptx.ts`).

Decks stored with legacy theme ids (`carbon`, `ivory`, ...) resolve to
`studioMist` via `themeById` fallback.

## Token change workflow

1. Edit `src/app/globals.css` (UI) or `src/lib/types.ts` (slides).
2. Add the pair to `scripts/contrast.mjs` and run
   `node scripts/contrast.mjs` — every functional pair must pass WCAG 2.1
   (>= 4.5:1 text, >= 3:1 UI boundaries). The script fails the build on any
   regression and rewrites `docs/COLOR_REPORT.md`.
3. Commit the regenerated report with the token change.

## Known deviations resolved in this implementation

- `StatusBadge` `generating` uses `text-ink-absolute` on lilac (11.77:1 in
  both modes) — not `text-ink` (1.12:1 in dark).
- `StatusBadge` `failed` uses `#000001` text on coral (5.51:1).
- Stock shadcn `Button` `destructive` uses `text-destructive-foreground`
  (`#000001`), and `outline`/`ghost` hover to `bg-tint/40` instead of
  flashing lime.
