# ProjectViva landing · design system (UI/UX Pro Max)

Source: `ui-ux-pro-max` skill v2.13.0, queried 2026-12-04.

- `--design-system "premium dark SaaS edtech landing" --variance 5 --motion 3 --density 3` returned
  Liquid Glass + Cormorant/Montserrat + black/gold. **Rejected**: glass is banned for this page and a
  luxury-fashion serif does not fit an edtech tool. Kept from it: Subtle motion tier (300–400 ms,
  8–16 px rise), Spacious density, "Avoid cheap visuals, fast animations", the pre-delivery checklist.
- Narrowed retry per the skill's query contract:
  - `--domain style "dark mode OLED premium SaaS"` → **Dark Mode (OLED)** (deep black, high contrast,
    minimal glow, visible focus, text contrast 7:1+). Used, with the glow kept as background light only.
  - `--domain typography "modern tech SaaS geometric"` → **Tech Startup: Space Grotesk + DM Sans**
    ("tech, startup, SaaS, AI products"). Used.
  - `--domain color` returned only light indigo/blue SaaS palettes → not used; palette below is the
    OLED style's neutrals with the fixed brand red.

## Style
Dark Mode (OLED), restrained. One red light source per section (hero glow, CTA pool). Solid surfaces,
hairline borders, no glass, no blur, no grain, no glowing buttons, no gradient on buttons.

## Typography
| Role | Font | Weight | Size / line-height / tracking |
|---|---|---|---|
| Display (h1) | Space Grotesk | 600 | clamp(44px, 7.4vw, 92px) / 1.0 / -0.045em |
| H2 | Space Grotesk | 600 | clamp(34px, 4.6vw, 56px) / 1.05 / -0.035em |
| H3 | Space Grotesk | 600 | 24px / 1.2 / -0.02em |
| Lead | DM Sans | 400 | 20px (18 mobile) / 1.55 |
| Body | DM Sans | 400 | 16px / 1.6 |
| Small / label | DM Sans | 500 | 14px, 12px eyebrow (uppercase .08em) |
| Code / file names | Geist Mono (already loaded by base) | 500 | 13–14px |

Scale steps only: 12 · 14 · 16 · 18 · 20 · 24 · 32 · 40 · 56 · 92.

## Palette (tokens in landing.css `body.landing`)
| Token | Hex | Use | Contrast on #07070A |
|---|---|---|---|
| `--bg` | #07070A | page | – |
| `--s1` | #0E0E12 | cards | – |
| `--s2` | #15151B | raised / hover | – |
| `--line` | rgba(255,255,255,.08) | hairlines | – |
| `--line-2` | rgba(255,255,255,.14) | control borders | – |
| `--t1` | #F5F5F7 | headings, body strong | 18.5 : 1 |
| `--t2` | #A6A6B0 | body | 8.3 : 1 |
| `--t3` | #8A8A95 | captions | 5.9 : 1 |
| `--red` | #D3172B | brand fills (buttons, bars, marks) | white on red 5.35 : 1 |
| `--red-ink` | #FF6B78 | small red text on dark | 7.3 : 1 |
| `--ok` | #4ADE80 | gains on dark | 11.6 : 1 |

Product windows keep the app's own light UI (#FFFFFF / #F7F7F8, ink #0B0B0F, mute #5E5E68 = 6.4 : 1).

## Spacing (8 px grid)
8 · 16 · 24 · 32 · 48 · 64 · 96 · 128 / 160 between sections (desktop), 96 (mobile).
Container 1200 px, gutters 24 px mobile / 40 px desktop.

## Radii & elevation
Radii: 8 chips · 12 buttons/inputs · 16 product windows · 24 section cards · 999 pills.
Shadows on dark: `--e1` inset top highlight + 1px dark; `--e2` adds `0 40px 80px -40px rgba(0,0,0,.9)`.
Product windows: `0 50px 100px -30px rgba(0,0,0,.9)` + 1px light ring.

## Icons
One set: the app's Lucide-style sprite, stroke 1.75 on the landing, 20 px in feature lists, 16 px inline.
Icons are decorative (`aria-hidden`); every link has visible text.

## Motion (Subtle tier)
- Hover/focus: 160 ms colour/border, 200 ms arrow nudge 3 px. Press: 1 px down.
- Reveal: opacity + 12 px rise, 600 ms, cubic-bezier(.22,1,.36,1), stagger 80 ms, once.
- Hero dashboard: GSAP tilt 12° → flat on scroll (scrubbed). Viva card: 7 s crossfade.
- Bars fill once when revealed. No loops, marquees, typing, wipes or parallax on text.
- `prefers-reduced-motion`: everything static and visible, crossfade off, GSAP off.

## Layout
Hero (unchanged structure) → Built for (one quiet row) → Product: 3 large alternating feature rows,
each with one big product visual, then a 3-item trust row → Results (before/after) → How it works
(3 steps, one large visual each) → CTA → Footer.
