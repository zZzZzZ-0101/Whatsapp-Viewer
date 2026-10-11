# Panda & pig themes — design reference

Chosen direction (Lai, 2026-10-10): **line-doodle** wallpaper style with **emoji-style chibi (Q萌) mascots** — round heads, droopy panda eye patches, big shiny eyes, "ω" mouth, blush, chubby pig snout; panda and pig used
three ways — as two selectable themes (alongside Bright/Dark/Light), as the chat
background doodle pattern, and as the animated mascot replacing the yellow blob.
Redesign scope: **medium** (palette, backgrounds, mascot, buttons/cards unified;
layout unchanged).

`zzz_styles.html` in this folder is the interactive chooser (open it in a browser).
It holds the source of truth for all six variants: palette tokens (`VARIANTS`),
stroke-only doodle motifs (`M`, `SETS`), the seamless tile generator
(`tileURI`) and both mascots (`mascot()`), including the blink / bob / floating
"Zzz" animations and their reduced-motion fallback.

Lai's final pick (variant · density · line weight · pattern strength):
**Built in Phase 5 (2026-10-12) with the defaults**, as Lai asked to go ahead:
all six variants are themes (Settings → Theme → Panda & pig), **熊猫 · 竹林 is the
default theme** for anyone who hasn't chosen one, density 中, line 中, strength 中 —
and density / line / strength are Settings controls, so any combination from the
chooser can be set in the viewer itself. The classic themes (Bright, Dark, Light,
Clean) stay, with the panda as their mascot; the yellow blob is gone.

Implementation notes for the phase that builds it:
- Port the tokens into the viewer's `body.theme-*` CSS variable system (each
  variant becomes a theme; light variants and their dark sibling share motifs).
- The doodle tile is generated at runtime from the motif table → data URI on
  `#chat-area` and `#brand-hero`; no image files, so the offline rule holds.
- Density / line / strength become Settings controls (EN + ZH strings).
- The mascot replaces `MASCOT_SVG_SMALL` and the hero mascot; the theme decides
  panda vs pig. Keep `prefers-reduced-motion` handling.
- Original drawings only; do not make them resemble any known cartoon character.
- Remove the Google Fonts line from the chooser's styling when porting: the
  viewer uses system fonts (offline rule). The chooser itself is a design doc and
  is not shipped.
