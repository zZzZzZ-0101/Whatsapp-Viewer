/* ============================================================
   SETTINGS — global appearance preferences (localStorage)
   ============================================================ */

const SETTINGS_KEY = 'wa-viewer-settings-v1';
/* "WV Noto Emoji" (styles/14) comes first: it holds emoji only, so text
   falls through to the system fonts; where it can't be drawn (Safari) the
   device's own emoji follow at the end. */
const FONT_STACKS = {
  system: '"WV Noto Emoji", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"',
  serif: '"WV Noto Emoji", ui-serif, "New York", Georgia, Cambria, "Times New Roman", "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", "Noto Serif SC", "Source Han Serif SC", serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"',
};
/* ============================================================
   PANDA & PIG (Phase 5) — Lai's line-doodle themes and Q萌 mascots.
   Source of truth: docs/design/zzz_styles.html (variants, motifs, tile
   generator, mascots). Original drawings. The doodle tile is generated
   here as an SVG data URI (no image files, nothing fetched); the mascot
   replaces the old yellow blob on the landing page and the loading screen.
   ============================================================ */
/* Appearance is three separate choices (Lai, 2026-10-14: "the themes and
   the skin and the 强调色 must work differently … each block chooses one,
   and together three decisions handle three separate things"):
     theme   the surfaces — bright | light | clean | dark
     skin    the decoration — none | panda | pig (pattern + mascot)
     accent  the colour — WhatsApp green, ten colours, and the four colour
             families of the old panda & pig themes
   A colour family on Light or Dark also tints the surfaces exactly as the old
   combined theme did (CSS body.theme-light.tint-bamboo …), so a setting
   migrated from v5 looks exactly as before (tests/e2e/appearance.mjs). Any
   other accent tints the header and your bubbles from its own colour. */
const ACCENT_PALETTES = {
  default: { a: '#25D366', b: '#128C7E' },     // WhatsApp brand green
  cyan:    { a: '#00BCD4', b: '#00838F' },
  blue:    { a: '#2196F3', b: '#1565C0' },
  indigo:  { a: '#5C6BC0', b: '#3949AB' },
  violet:  { a: '#9575CD', b: '#7E57C2' },
  pink:    { a: '#EC407A', b: '#C2185B' },
  rose:    { a: '#EF5350', b: '#C62828' },
  orange:  { a: '#FB8C00', b: '#E65100' },
  amber:   { a: '#F9A825', b: '#F57F17' },
  teal:    { a: '#26A69A', b: '#00796B' },
  // The colour families (da/db: on Dark; doodle colours; which themes they tint).
  bamboo:  { a: '#3E7D5A', b: '#306246', da: '#7CC99D', db: '#96d4b1', doodle: '#4E7A5A', ddoodle: '#7CB592', heroDoodle: '#FFFFFF', tint: { light: true, dark: true } },
  ink:     { a: '#B23A2E', b: '#8b2d24', doodle: '#2A2926', heroDoodle: '#F3F1EB', tint: { light: true } },
  sakura:  { a: '#D2577E', b: '#a44462', da: '#F28FB0', db: '#f5a5c0', doodle: '#D06F8D', ddoodle: '#C77C96', heroDoodle: '#FFFFFF', tint: { light: true, dark: true } },
  peach:   { a: '#DE7350', b: '#ad5a3e', doodle: '#D9825F', heroDoodle: '#FFFFFF', tint: { light: true } },
};
const THEME_KEYS = ['bright', 'light', 'clean', 'dark'];
const SKIN_KEYS = ['none', 'panda', 'pig'];
/* The mascot's face per animal: light, dark, and a colour family's own. */
const SKIN_FACES = {
  panda: { light: { face: '#FFFFFF', fdark: '#1F2621', cheek: '#F2B6B0' }, dark: { face: '#EEF3EF', fdark: '#0E1411', cheek: '#C98F8A' }, ink: { face: '#FBFAF6', fdark: '#1C1B19', cheek: '#E9A99E' } },
  pig:   { light: { face: '#FAC6D3', fdark: '#E58FA8', cheek: '#F07F9E' }, dark: { face: '#F4B8C8', fdark: '#D77E9A', cheek: '#E86C90' }, peach: { face: '#FFD3C2', fdark: '#EFA48A', cheek: '#F2876C' } },
};
/* The old combined themes → (theme, skin, accent). */
const OLD_COMBINED_THEMES = {
  bamboo: ['light', 'panda', 'bamboo'], ink: ['light', 'panda', 'ink'], nightbamboo: ['dark', 'panda', 'bamboo'],
  sakura: ['light', 'pig', 'sakura'], peach: ['light', 'pig', 'peach'], strawberrynight: ['dark', 'pig', 'sakura'],
};
/* An accent's palette: one of the fourteen, or "custom" — the reader's own
   colour from the palette's last swatch (2026-11-29), its darker partner
   derived (22 % toward black). Readability is still applyReadableColors'. */
const HEX_RE = /^#[0-9a-f]{6}$/i;
function accentPal(s) {
  if (s.accent === 'custom' && HEX_RE.test(s.accentHex || '')) {
    const n = parseInt(s.accentHex.slice(1), 16), k = 0.78;
    const dark = '#' + [16, 8, 0].map(sh => Math.round(((n >> sh) & 255) * k).toString(16).padStart(2, '0')).join('');
    return { a: s.accentHex.toLowerCase(), b: dark };
  }
  return ACCENT_PALETTES[s.accent] || ACCENT_PALETTES.default;
}
/* The accent's two colours as shown on this theme. */
function accentColours(s) {
  const pal = accentPal(s);
  // Clean's default accent is WhatsApp's current teal (the green would be
  // loud on its white header); any accent the reader picks still applies.
  if (s.theme === 'clean' && s.accent === 'default') return { a: '#00a884', b: '#008069' };
  return s.theme === 'dark' && pal.da ? { a: pal.da, b: pal.db } : { a: pal.a, b: pal.b };
}
/* Everything the mascot needs (skin "none" still shows the panda as the
   app's own mark — the landing page and loading screen have no other). */
function mascotLook(s) {
  const animal = s.skin === 'pig' ? 'pig' : 'panda', dark = s.theme === 'dark';
  const faces = SKIN_FACES[animal];
  return { animal, ...((!dark && faces[s.accent]) || (dark ? faces.dark : faces.light)), accent: accentColours(s).a };
}
const DOODLE_MOTIFS = {
  pandaFace: '<path d="M-13.2 -4.8 A5.8 5.8 0 1 1 -4.8 -13.2 M4.8 -13.2 A5.8 5.8 0 1 1 13.2 -4.8"/><circle r="14"/><ellipse cx="-5.6" cy="1" rx="3.4" ry="4.6" transform="rotate(35 -5.6 1)"/><ellipse cx="5.6" cy="1" rx="3.4" ry="4.6" transform="rotate(-35 5.6 1)"/><circle cx="-5.2" cy="0.6" r=".7"/><circle cx="5.2" cy="0.6" r=".7"/><ellipse cy="6" rx="1.8" ry="1.2"/><path d="M-3 8.6 q1.5 1.9 3 0 q1.5 1.9 3 0"/>',
  bamboo: '<path d="M-3 18 V-18 M-3 6 h6 M-3 -6 h6 M3 18 V-18"/><path d="M3 -6 Q14 -12 18 -20 Q8 -16 3 -6 M3 6 Q14 4 19 -2"/>',
  leaf: '<path d="M-14 8 Q-2 -14 14 -10 Q4 10 -14 8 Z M-14 8 Q0 -2 10 -8"/>',
  paw: '<ellipse cx="0" cy="6" rx="8" ry="6.5"/><circle cx="-9" cy="-4" r="3.2"/><circle cx="-3" cy="-9" r="3.2"/><circle cx="4" cy="-9" r="3.2"/><circle cx="10" cy="-4" r="3.2"/>',
  zzz: '<path d="M-14 -2 h8 l-8 8 h8 M-2 -10 h7 l-7 7 h7 M9 -17 h6 l-6 6 h6"/>',
  heart: '<path d="M0 10 C-14 0 -12 -12 -4 -11 C-1 -10 0 -7 0 -6 C0 -7 1 -10 4 -11 C12 -12 14 0 0 10 Z"/>',
  star: '<path d="M0 -10 L3 -3 L10 -3 L4.5 1.5 L6.5 9 L0 4.8 L-6.5 9 L-4.5 1.5 L-10 -3 L-3 -3 Z"/>',
  pigFace: '<path d="M-12.4 -7 C-17 -14 -15 -19 -7 -13.2 M12.4 -7 C17 -14 15 -19 7 -13.2"/><circle r="14"/><ellipse cy="4.5" rx="6.8" ry="5"/><ellipse cx="-2.6" cy="4.5" rx=".9" ry="1.6"/><ellipse cx="2.6" cy="4.5" rx=".9" ry="1.6"/><circle cx="-6.2" cy="-3.2" r=".9"/><circle cx="6.2" cy="-3.2" r=".9"/><path d="M-11.5 2 l-2 .8 M11.5 2 l2 .8"/>',
  tail: '<path d="M-14 6 C-6 6 -6 -6 0 -6 C6 -6 6 4 0 4 C-4 4 -4 -1 0 -1 C4 -1 8 -6 14 -10"/>',
  flower: '<circle r="3"/><circle cy="-8" r="5"/><circle cx="7.6" cy="-2.5" r="5"/><circle cx="4.7" cy="6.5" r="5"/><circle cx="-4.7" cy="6.5" r="5"/><circle cx="-7.6" cy="-2.5" r="5"/>',
  snout: '<ellipse rx="10" ry="7"/><ellipse cx="-3.5" rx="1.6" ry="2.6"/><ellipse cx="3.5" rx="1.6" ry="2.6"/>',
  bubble: '<path d="M-14 -10 h28 a4 4 0 0 1 4 4 v10 a4 4 0 0 1 -4 4 h-18 l-8 6 v-6 h-2 a4 4 0 0 1 -4 -4 v-10 a4 4 0 0 1 4 -4 Z M-8 -1 h4 M-1 -1 h4 M6 -1 h4"/>',
};
const DOODLE_SETS = { panda: ['pandaFace', 'bamboo', 'leaf', 'paw', 'zzz', 'heart', 'bubble', 'star'], pig: ['pigFace', 'tail', 'flower', 'snout', 'zzz', 'heart', 'bubble', 'star'] };
const DOODLE_DENSITY = { sparse: 210, medium: 160, dense: 118 };
const DOODLE_LINE = { thin: 1.3, medium: 1.8, thick: 2.4 };
const DOODLE_STRENGTH = { light: 0.18, medium: 0.3, strong: 0.45 };
/* One seamless 200×200 tile: eight motifs at fixed cells, seeded rotation
   and scale (the same picture every time), as an SVG data URI. */
function doodleTile(animal, color, stroke, alpha) {
  let seed = animal === 'panda' ? 7 : 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const set = DOODLE_SETS[animal];
  const cells = [[40, 36], [128, 28], [182, 98], [92, 104], [30, 150], [150, 168], [70, 190], [190, 10]];
  let g = '';
  cells.forEach(([x, y], i) => {
    const rot = Math.round((r() - 0.5) * 50), sc = (0.75 + r() * 0.35).toFixed(2);
    g += `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})">${DOODLE_MOTIFS[set[i % set.length]]}</g>`;
  });
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'><g fill='none' stroke='${color}' stroke-opacity='${alpha}' stroke-width='${stroke}' stroke-linecap='round' stroke-linejoin='round'>${g}</g></svg>`;
  // Built only from the constants above (never user data).
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
function _shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return '#' + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0');
}
let _mascotId = 0;
/* The mascot as an SVG string: blinking eyes, a gentle bob and, with
   `zzz`, floating Z's — all CSS, off under prefers-reduced-motion. */
function mascotSVG(look, size, zzz) {
  const v = look;
  const id = 'zm' + (++_mascotId);
  const grad = `<defs><radialGradient id="${id}" cx="42%" cy="36%" r="70%"><stop offset="0" stop-color="${v.face}"/><stop offset=".72" stop-color="${v.face}"/><stop offset="1" stop-color="${_shadeHex(v.face, 0.9)}"/></radialGradient></defs>`;
  const z = zzz ? `<g fill="none" stroke="${v.accent}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="zm-z" d="M80 20 h7 l-7 7 h7"/><path class="zm-z zm-z2" d="M85 11 h6 l-6 6 h6"/><path class="zm-z zm-z3" d="M90 3 h5 l-5 5 h5"/></g>` : '';
  const open = `<svg class="zmascot" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false">${grad}${z}<g class="zm-bob">`;
  if (v.animal === 'panda') {
    const ink = '#22272B';
    return open +
      `<circle cx="21" cy="29" r="13.5" fill="${ink}"/><circle cx="79" cy="29" r="13.5" fill="${ink}"/>` +
      `<circle cx="21" cy="29" r="6" fill="#3A4147"/><circle cx="79" cy="29" r="6" fill="#3A4147"/>` +
      `<ellipse cx="50" cy="58" rx="40" ry="35" fill="url(#${id})" stroke="${ink}" stroke-width="2"/>` +
      `<ellipse cx="33" cy="56" rx="11.5" ry="14.5" transform="rotate(38 33 56)" fill="${ink}"/>` +
      `<ellipse cx="67" cy="56" rx="11.5" ry="14.5" transform="rotate(-38 67 56)" fill="${ink}"/>` +
      `<g class="zm-eye"><circle cx="35" cy="54" r="5.6" fill="#fff"/><circle cx="35.8" cy="54.8" r="3.4" fill="${ink}"/><circle cx="34.2" cy="52.6" r="1.5" fill="#fff"/></g>` +
      `<g class="zm-eye"><circle cx="65" cy="54" r="5.6" fill="#fff"/><circle cx="64.2" cy="54.8" r="3.4" fill="${ink}"/><circle cx="62.6" cy="52.6" r="1.5" fill="#fff"/></g>` +
      `<ellipse cx="50" cy="67" rx="5.8" ry="4" fill="${ink}"/><ellipse cx="48.4" cy="65.8" rx="1.8" ry="1" fill="#fff" opacity=".55"/>` +
      `<path d="M44 71.5 q3 3.8 6 0 q3 3.8 6 0" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<ellipse cx="20" cy="70" rx="6.5" ry="3.8" fill="${v.cheek}" opacity=".6"/><ellipse cx="80" cy="70" rx="6.5" ry="3.8" fill="${v.cheek}" opacity=".6"/>` +
      `</g></svg>`;
  }
  const line = '#B5577A', ink = '#3A1F29';
  const ear = `<path d="M21 42 C11 24 16 11 37 21 C33 31 28 37 21 42 Z" fill="${v.fdark}" stroke="${line}" stroke-width="2" stroke-linejoin="round"/><path d="M23.5 34 C19 25 21.5 19 31 24 C28.5 28.5 26.5 31.5 23.5 34 Z" fill="${v.cheek}" opacity=".55"/>`;
  return open + ear + `<g transform="translate(100 0) scale(-1 1)">${ear}</g>` +
    `<ellipse cx="50" cy="58" rx="40" ry="35" fill="url(#${id})" stroke="${line}" stroke-width="2"/>` +
    `<g class="zm-eye"><ellipse cx="34" cy="51" rx="4" ry="4.8" fill="${ink}"/><circle cx="32.7" cy="49.4" r="1.4" fill="#fff"/></g>` +
    `<g class="zm-eye"><ellipse cx="66" cy="51" rx="4" ry="4.8" fill="${ink}"/><circle cx="64.7" cy="49.4" r="1.4" fill="#fff"/></g>` +
    `<ellipse cx="50" cy="67" rx="15.5" ry="11.5" fill="${v.fdark}" stroke="${line}" stroke-width="2"/>` +
    `<ellipse cx="45" cy="62.5" rx="6" ry="2.6" fill="#fff" opacity=".35"/>` +
    `<ellipse cx="44.5" cy="67.5" rx="2.6" ry="4" fill="${line}"/><ellipse cx="55.5" cy="67.5" rx="2.6" ry="4" fill="${line}"/>` +
    `<ellipse cx="19" cy="66" rx="6.5" ry="3.8" fill="${v.cheek}" opacity=".65"/><ellipse cx="81" cy="66" rx="6.5" ry="3.8" fill="${v.cheek}" opacity=".65"/>` +
    `</g></svg>`;
}
/* Skin → doodle tiles (chat, landing, hero) and the mascots on screen. The
   pattern's colour comes from the accent (colour is the accent's job); a
   colour family keeps its own doodle colours. */
function applySkin(s) {
  const root = document.documentElement.style;
  if (s.skin === 'panda' || s.skin === 'pig') {
    const pal = accentPal(s), dark = s.theme === 'dark';
    const acc = accentColours(s);
    const doodle = dark ? (pal.ddoodle || acc.a) : (pal.doodle || acc.b);
    // On a coloured header (Bright's, a colour family's) the hero pattern is
    // light; on a pale or dark one it takes the pattern colour.
    const heroDoodle = dark ? doodle : pal.tint && s.theme === 'light' ? pal.heroDoodle : s.theme === 'bright' ? '#FFFFFF' : doodle;
    const size = DOODLE_DENSITY[s.doodleDensity] || 160, line = DOODLE_LINE[s.doodleLine] || 1.8, alpha = DOODLE_STRENGTH[s.doodleStrength] || 0.3;
    root.setProperty('--doodle-tile', doodleTile(s.skin, doodle, line, alpha));
    root.setProperty('--doodle-tile-hero', doodleTile(s.skin, heroDoodle, line, Math.min(0.5, alpha + 0.05)));
    root.setProperty('--doodle-size', size + 'px');
  } else {
    for (const p of ['--doodle-tile', '--doodle-tile-hero', '--doodle-size']) root.removeProperty(p);
  }
  for (const el of document.querySelectorAll('.hero-mark')) el.innerHTML = mascotSVG(mascotLook(s), 104, true);
}

const DEFAULT_SETTINGS = {
  fontSize: 14.5,
  bubbleWidth: 65,
  chatWidth: 980,
  density: 'normal',
  fontFamily: 'system',      // 'system' | 'serif' — both offline stacks (FONT_STACKS)
  theme: 'light',           // surfaces: bright | light | clean | dark
  themePicked: true,        // a new reader opens on Light + Panda + Bamboo (Lai, 2026-11-29); false = follow the device's dark mode (Settings → Look)
  skin: 'panda',            // decoration: none | panda | pig
  accent: 'bamboo',         // colour (ACCENT_PALETTES) — light + panda + bamboo = 竹林, Lai's default since Phase 5
  doodleDensity: 'medium',  // panda & pig background pattern: sparse | medium | dense
  doodleLine: 'medium',     //                                  thin | medium | thick
  doodleStrength: 'medium', //                                  light | medium | strong
  settingsVersion: 6,       // bumps when stored settings need a one-time migration
  globalBg: null,
  lightboxLocate: false,
  storyChanges: true,       // Memories → Story shows other real moments each day (Lai, 2026-10-15)
  keepChatText: true,       // the list opens a chat with one click: its text kept on this device (32; Lai, 2026-11-25)
  copyRule: { level: 'balanced', win: 60, same: true },   // photos sent twice: how strict, how far apart, same person (25)
  resumeReading: true,      // a chat reopens where it was last read (37, 2026-11-29)
  autoHideCopies: true,     // photos the export holds twice, when sure, are hidden by themselves (2026-11-29)
  showSearchPanel: true,    // When true, typing in search auto-opens the
                            // results panel. Off-switch lives here only —
                            // no toolbar toggle, no × on the panel itself.
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    // Drop legacy wallpaper fields — they were preset images we no longer
    // support; only per-chat custom uploads + theme-driven backgrounds remain.
    delete parsed.wallpaper;
    delete parsed.customBackground;
    delete parsed.logRetention;   // activity logs removed (L-10)
    // Theme migrations (migrateSettings): v5 Bright → 竹林, v6 the three
    // separate choices.
    // Web fonts were removed (L-04): Outfit / Inter / Roboto / 'system-ui'
    // all become the system stack (sanitizeSettings maps unknown fonts).
    return sanitizeSettings(parsed);
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

/* Settings and chat profiles can arrive from an imported backup (or a
   hand-edited localStorage), so every value is checked against what the
   UI could have produced before it reaches CSS or the DOM (L-11). Invalid
   values fall back to the default; report.dropped counts them. */
const ACCENT_KEYS = Object.keys(ACCENT_PALETTES);
/* Settings from an older version — stored, or inside an imported backup —
   become today's, once:
   v5 (Phase 5, Lai: "change the whole interface to the panda and pig"):
      Bright, the old default, became 竹林 · Bamboo;
   v6 (2026-10-15): one combined theme → theme + skin + accent. A panda/pig
      theme keeps exactly its look (light + panda + bamboo = 竹林); a classic
      theme keeps no pattern; an accent the reader had picked stays. */
function migrateSettings(raw) {
  const r = { ...raw };
  const v = Number.isInteger(r.settingsVersion) ? r.settingsVersion : 0;
  if (v < 5 && r.theme === 'bright') r.theme = 'bamboo';
  if (v < 6) {
    const m = OLD_COMBINED_THEMES[r.theme];
    if (m) {
      const own = r.accent && r.accent !== 'default' && ACCENT_PALETTES[r.accent];
      r.theme = m[0]; r.skin = m[1]; r.accent = own ? r.accent : m[2];
    } else if (THEME_KEYS.includes(r.theme)) {
      r.skin = 'none';
      if (!r.accent) r.accent = 'default';
    }
    r.settingsVersion = 6;
  }
  return r;
}
function sanitizeSettings(raw, report) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  raw = migrateSettings(raw);
  const bad = () => { if (report) report.dropped = (report.dropped || 0) + 1; };
  const num = (k, lo, hi) => {
    if (raw[k] === undefined) return;
    if (typeof raw[k] === 'number' && isFinite(raw[k]) && raw[k] >= lo && raw[k] <= hi) out[k] = raw[k]; else bad();
  };
  const oneOf = (k, list) => {
    if (raw[k] === undefined) return;
    if (list.includes(raw[k])) out[k] = raw[k]; else bad();
  };
  num('fontSize', 11, 22);
  num('bubbleWidth', 45, 90);
  num('chatWidth', 600, 1600);
  oneOf('density', ['compact', 'normal', 'spacious']);
  oneOf('theme', THEME_KEYS);
  // A theme other than the default was chosen by the reader in an older
  // version (there was no device-following then): it stays theirs.
  // (2026-11-29) Settings from before the device-following switch existed
  // never followed the device: they keep their theme. Someone who has been
  // following it (themePicked: false stored by 2.0.0) still does.
  if (typeof raw.themePicked === 'boolean') out.themePicked = raw.themePicked;
  else if (raw.themePicked !== undefined) bad();
  else out.themePicked = true;
  // Following the device only ever gives the default or Dark: any other
  // stored theme was the reader's choice.
  if (!out.themePicked && out.theme !== DEFAULT_SETTINGS.theme && out.theme !== 'dark') out.themePicked = true;
  oneOf('skin', SKIN_KEYS);
  oneOf('doodleDensity', Object.keys(DOODLE_DENSITY));
  oneOf('doodleLine', Object.keys(DOODLE_LINE));
  oneOf('doodleStrength', Object.keys(DOODLE_STRENGTH));
  if (raw.settingsVersion !== undefined) { if (Number.isInteger(raw.settingsVersion) && raw.settingsVersion > 0 && raw.settingsVersion < 100) out.settingsVersion = raw.settingsVersion; else bad(); }
  if (raw.accent === 'custom' && HEX_RE.test(raw.accentHex || '')) { out.accent = 'custom'; out.accentHex = raw.accentHex.toLowerCase(); }
  else oneOf('accent', ACCENT_KEYS);
  if (raw.accentHex !== undefined && HEX_RE.test(raw.accentHex) && !out.accentHex) out.accentHex = raw.accentHex.toLowerCase();
  if (raw.fontFamily !== undefined) out.fontFamily = FONT_STACKS[raw.fontFamily] ? raw.fontFamily : 'system';
  if (raw.globalBg != null) { if (safeImageSrc(raw.globalBg)) out.globalBg = raw.globalBg; else bad(); }
  if (raw.copyRule !== undefined) {
    const r = raw.copyRule;
    // The windows are COPY_WINDOWS (25): 10 s, 30 s, 1 minute. 5 minutes,
    // 30 minutes and a day were offered until 2026-12-04 (Lai: "one minute is
    // the maximum"): a rule saved with one of them keeps its level and person
    // choice and falls back to the default window — a migration, not damage.
    const WINS = [10, 30, 60], OLD_WINS = [300, 1800, 86400];
    if (r && typeof r === 'object' && ['strict', 'balanced', 'loose'].includes(r.level) && (WINS.includes(r.win) || OLD_WINS.includes(r.win)) && typeof r.same === 'boolean')
      out.copyRule = { level: r.level, win: WINS.includes(r.win) ? r.win : DEFAULT_SETTINGS.copyRule.win, same: r.same };
    else bad();
  }
  for (const k of ['lightboxLocate', 'showSearchPanel', 'storyChanges', 'keepChatText', 'dayPanel', 'autoHideCopies', 'resumeReading']) {
    if (raw[k] === undefined) continue;
    if (typeof raw[k] === 'boolean') out[k] = raw[k]; else bad();
  }
  return out;
}
function sanitizeChatMeta(raw, report) {
  const bad = () => { if (report) report.dropped = (report.dropped || 0) + 1; };
  if (!raw || typeof raw !== 'object' || typeof raw.chatId !== 'string' || !raw.chatId) { bad(); return null; }
  const out = { ...raw };
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const avatars = {};
  if (plain(raw.avatars)) {
    for (const [k, v] of Object.entries(raw.avatars)) { if (safeImageSrc(v)) avatars[k] = v; else bad(); }
  } else if (raw.avatars !== undefined) bad();
  out.avatars = avatars;
  const names = {};
  if (plain(raw.displayNames)) {
    for (const [k, v] of Object.entries(raw.displayNames)) { if (typeof v === 'string' && v.length <= 200) names[k] = v; else bad(); }
  } else if (raw.displayNames !== undefined) bad();
  out.displayNames = names;
  for (const f of ['customBg', 'groupPhoto']) {
    if (out[f] != null && !safeImageSrc(out[f])) { delete out[f]; bad(); }
  }
  for (const f of ['myName', 'groupName']) {
    if (out[f] != null && typeof out[f] !== 'string') { delete out[f]; bad(); }
  }
  if (out.removedSenders !== undefined && !(Array.isArray(out.removedSenders) && out.removedSenders.every(x => typeof x === 'string'))) { delete out.removedSenders; bad(); }
  if (out.bookmarks !== undefined && !plain(out.bookmarks)) { delete out.bookmarks; bad(); }
  for (const f of ['meConfirmed', 'meNone']) {
    if (out[f] !== undefined && typeof out[f] !== 'boolean') { delete out[f]; bad(); }
  }
  if (out.corrections !== undefined) {
    const c = sanitizeCorrections(out.corrections, bad);
    if (c) out.corrections = c; else delete out.corrections;
  }
  if (out.copyScan !== undefined && !(plain(out.copyScan) && Number.isFinite(out.copyScan.at) && Number.isFinite(out.copyScan.n))) { delete out.copyScan; bad(); }
  // The Story's memory (L-49): which day, what it showed, what was seen, pins.
  if (out.story !== undefined) {
    const s = plain(out.story) ? { ...out.story } : out.story, fp = v => typeof v === 'string' && /^f[0-9a-z]{1,12}$/.test(v);
    // Today's memory adds its own keys to the seen list: a kept moment's
    // return ("kw" / "km" / "kq" / "ky3" + its key) and a phrase ("w:…").
    const seenKey = v => fp(v) || (typeof v === 'string' && (/^(?:k(?:w|m|q|y\d{1,3})|a\d{4})f[0-9a-z]{1,12}$/.test(v) || (v.startsWith('w:') && v.length <= 200)));
    const isoDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const lensOk = L => plain(L) && Object.entries(L).length <= 20 && Object.entries(L).every(([k, v]) => /^[a-z]{2,12}$/.test(k) && Array.isArray(v) && v.length <= 4 &&
      v.every((x, j) => (j < 2 ? Number.isInteger(x) && x >= 0 && x < 1e6 : x === 0 || isoDay(x))));
    const todayOk = d => plain(d) && isoDay(d.day) && typeof d.lens === 'string' && /^[a-z]{2,12}$/.test(d.lens) && seenKey(d.key) && (d.n === undefined || (Number.isInteger(d.n) && d.n >= 0 && d.n < 1e4)) &&
      // The card as it was first drawn that day (38-memories-daily.js): a busy day's lines and topics; a phrase's first use and count.
      (d.lines === undefined || (Array.isArray(d.lines) && d.lines.length <= 5 && d.lines.every(fp))) &&
      (d.topics === undefined || (Array.isArray(d.topics) && d.topics.length <= 5 && d.topics.every(x => typeof x === 'string' && x.length <= 200))) &&
      (d.at === undefined || fp(d.at)) && (d.since === undefined || (Number.isInteger(d.since) && d.since >= 0 && d.since < 1e9)) &&
      (d.ck === undefined || (typeof d.ck === 'string' && /^\d{1,12}\|\d{1,20}$/.test(d.ck)));
    if (plain(s) && s.today !== undefined && !todayOk(s.today)) { delete s.today; bad(); }   // today's card is drawn anew; the pins stay
    if (plain(s) && (s.day === undefined || isoDay(s.day)) &&
        (s.shown === undefined || (Array.isArray(s.shown) && s.shown.length <= 2000 && s.shown.every(fp))) &&
        (s.seen === undefined || (Array.isArray(s.seen) && s.seen.length <= 2000 && s.seen.every(seenKey))) &&
        (s.pins === undefined || (plain(s.pins) && Object.entries(s.pins).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && fp(v)))) &&
        (s.photos === undefined || (plain(s.photos) && Object.entries(s.photos).length <= 2000 && Object.entries(s.photos).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && fp(v)))) &&
        (s.quotes === undefined || (plain(s.quotes) && Object.entries(s.quotes).length <= 2000 && Object.entries(s.quotes).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && fp(v)))) &&
        (s.lens === undefined || lensOk(s.lens))) {
      out.story = {};
      const known = new Set(['day', 'shown', 'seen', 'pins', 'photos', 'quotes', 'today', 'lens']);
      for (const f of Object.keys(s)) if (known.has(f) && s[f] !== undefined) out.story[f] = s[f];   // in its own order: a backup reads back the same
    } else { delete out.story; bad(); }
  }
  if (out.keepsake !== undefined) {
    const k = out.keepsake;
    if (plain(k) && (k.title === undefined || (typeof k.title === 'string' && k.title.length <= 120)) && (k.note === undefined || (typeof k.note === 'string' && k.note.length <= 1000))) {
      out.keepsake = {};
      if (k.title !== undefined) out.keepsake.title = k.title;
      if (k.note !== undefined) out.keepsake.note = k.note;
    } else { delete out.keepsake; bad(); }
  }
  // Same chat, another export (L-26): this export's sample of message
  // fingerprints, the chat it uses, and the chats it is not.
  if (out.sample !== undefined && !(Array.isArray(out.sample) && out.sample.length <= 64 && out.sample.every(v => typeof v === 'string' && /^[0-9a-z]{1,12}$/.test(v)))) { delete out.sample; bad(); }
  if (out.linkedTo !== undefined && !(typeof out.linkedTo === 'string' && out.linkedTo && out.linkedTo.length <= 4000 && out.linkedTo !== out.chatId)) { delete out.linkedTo; bad(); }
  if (out.notSameAs !== undefined && !(Array.isArray(out.notSameAs) && out.notSameAs.length <= 50 && out.notSameAs.every(v => typeof v === 'string' && v.length <= 4000))) { delete out.notSameAs; bad(); }
  return out;
}

function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; } catch (_) { return false; /* quota / blocked storage — settings stay in-memory only */ }
}

/* ---------- Readable colours for any theme and accent (WCAG 2.1 AA) ----------
   Themes and accents are chosen for how they look, and some carry text that
   is too faint to read: white on WhatsApp's own #25D366 is 2:1, AA asks for
   4.5:1. After a theme or accent is applied, each colour that carries text is
   checked against what it sits on and, only if it falls short, moved toward
   black or white by the least amount that passes (a 14-step bisection on the
   mix amount: O(1), once per settings change). A colour that already passes
   stays exactly as designed, so the header keeps its hue — just deeper.
     --hero-bg        header and panel headers, behind --hero-text and the
                      translucent --hero-info-bg buttons
     --hero-text-dim  the header's second line
     --accent-fill    an accent background that carries white text
     --accent-ink     accent-coloured text on cards, strips and tinted chips */
const AA_MIN = 4.6;   // 4.5 plus a little room for anti-aliased edges
function _cssRgba(str) {
  const s = String(str || '').trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1]; return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)).concat(1); }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]];
  return null;
}
function _over(fg, bg) { return [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1); }
function _relLum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
function contrastRatio(a, b) { const x = _relLum(a), y = _relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function _mixTo(c, to, t) { return [0, 1, 2].map(i => c[i] + (to[i] - c[i]) * t).concat(1); }
function _hexOf(c) { return '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }
/* The colour nearest to `c` (toward black or toward white, whichever needs
   the smaller move) for which ok() holds; `c` itself when it already does. */
function _nudgeColor(c, ok) {
  if (ok(c)) return c;
  let best = null, bestT = 2;
  for (const to of [[0, 0, 0], [255, 255, 255]]) {
    if (!ok(_mixTo(c, to, 1))) continue;
    let lo = 0, hi = 1;
    for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (ok(_mixTo(c, to, m))) hi = m; else lo = m; }
    if (hi < bestT) { bestT = hi; best = _mixTo(c, to, hi); }
  }
  return best || c;
}
/* The theme's own token values, read from the stylesheet's rules (":root" and
   "body.theme-…" declarations that apply to <body> now), not from
   getComputedStyle: reading computed styles right after a theme switch
   forces the browser to restyle the whole chat an extra time (+200–400 ms
   on a 123k chat, measured). element.matches() never forces a restyle.
   Cascade, as CSS does it: a declaration on <body> beats an inherited one;
   among <body> rules the more specific, then the later wins; <html>'s inline
   style (the accent) beats ":root". var(--x, fallback) is followed. O(R) per
   call over the R matching rules (collected once). */
let _tokenRules = null;
function _themeToken(name) {
  if (!_tokenRules) {
    _tokenRules = [];
    for (const sh of document.styleSheets) {
      let rules;
      try { rules = sh.cssRules; } catch (_) { continue; }
      for (const r of rules) {
        if (r.type !== 1 || !/^(:root|body(\.[\w-]+)+)$/.test(r.selectorText)) continue;
        const own = [];
        for (let k = 0; k < r.style.length; k++) if (r.style[k].startsWith('--')) own.push(r.style[k]);
        if (own.length) _tokenRules.push({ sel: r.selectorText, style: r.style, spec: (r.selectorText.match(/\./g) || []).length, root: r.selectorText === ':root' });
      }
    }
  }
  const body = document.body, root = document.documentElement;
  const resolve = (n, depth) => {
    if (depth > 8) return '';
    let best = null;
    for (const r of _tokenRules) {
      if (r.root || !r.style.getPropertyValue(n) || !body.matches(r.sel)) continue;
      if (!best || r.spec >= best.spec) best = r;
    }
    let v = best ? best.style.getPropertyValue(n).trim() : '';
    if (!v) v = root.style.getPropertyValue(n).trim();
    if (!v) for (const r of _tokenRules) if (r.root && r.style.getPropertyValue(n)) v = r.style.getPropertyValue(n).trim();
    const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(v);
    if (m) return resolve(m[1], depth + 1) || (m[2] || '').trim();
    return v;
  };
  return resolve(name, 0);
}
function _setVar(el, name, value) {
  if (value == null) { if (el.style.getPropertyValue(name)) el.style.removeProperty(name); }
  else if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}
function applyReadableColors() {
  const body = document.body, root = document.documentElement;
  const get = v => _cssRgba(_themeToken(v));
  const card = get('--card-bg') || [255, 255, 255, 1];
  const hero0 = get('--hero-bg'), heroText = get('--hero-text'), dim = get('--hero-text-dim'), info = get('--hero-info-bg');
  let heroBg = null, heroDim = null;
  if (hero0 && heroText) {
    const h0 = _over(hero0, card);
    const ok = bg => contrastRatio(heroText, bg) >= AA_MIN && (!info || contrastRatio(heroText, _over(info, bg)) >= AA_MIN);
    const bg = _nudgeColor(h0, ok);
    if (bg !== h0) heroBg = _hexOf(bg);
    if (dim) {
      const d = _over(dim, bg), d2 = _nudgeColor(d, x => contrastRatio(x, bg) >= AA_MIN);
      if (d2 !== d) heroDim = _hexOf(d2);
    }
  }
  _setVar(body, '--hero-bg', heroBg);
  _setVar(body, '--hero-text-dim', heroDim);
  const accent = get('--accent'), accent2 = get('--accent-2');
  let fill = null, ink = null;
  if (accent) {
    const white = [255, 255, 255, 1];
    fill = _hexOf(_nudgeColor(accent, c => contrastRatio(white, c) >= AA_MIN));
    const p2 = get('--panel-2');
    const bgs = [card, p2 ? _over(p2, card) : card, _mixTo(card, accent, 0.18)];
    const base = [accent, accent2].filter(Boolean).sort((a, b) => contrastRatio(b, card) - contrastRatio(a, card))[0];
    ink = _hexOf(_nudgeColor(base, c => bgs.every(b => contrastRatio(c, b) >= AA_MIN)));
  }
  _setVar(root, '--accent-fill', fill);
  _setVar(root, '--accent-ink', ink);
}

/* The surfaces an accent colours when it isn't a colour family: Light's
   header and your bubbles, Dark's header and bubbles, Bright's and Clean's
   bubbles (Bright's header already IS the accent; Clean's stays white). The
   default green keeps each theme exactly as designed. Written into one
   stylesheet rule (body.accent-surface.accent-surface — more specific than a
   theme, so it wins), updated in place; applyReadableColors() then checks the
   result like any theme colour. O(1). */
function _mixHex(a, b, t) {
  const x = _cssRgba(a), y = _cssRgba(b);
  return _hexOf([0, 1, 2].map(k => x[k] + (y[k] - x[k]) * t).concat(1));
}
let _accentRule = null;
function applyAccentSurfaces(s, tint, acc) {
  if (!_accentRule) {
    const el = document.createElement('style');
    el.id = 'accent-surface';
    el.textContent = 'body.accent-surface.accent-surface { }';
    document.head.appendChild(el);
    _accentRule = el.sheet.cssRules[0];
  }
  const st = _accentRule.style;
  for (const k of ['--hero-bg', '--bubble-me']) st.removeProperty(k);
  const on = s.accent !== 'default' && !tint;
  if (on) {
    const a = acc.a;
    if (s.theme === 'light') { st.setProperty('--hero-bg', _mixHex(a, '#ffffff', 0.62)); st.setProperty('--bubble-me', _mixHex(a, '#ffffff', 0.85)); }
    else if (s.theme === 'dark') { st.setProperty('--hero-bg', _mixHex(a, '#0b141a', 0.72)); st.setProperty('--bubble-me', _mixHex(a, '#0b141a', 0.62)); }
    else st.setProperty('--bubble-me', _mixHex(a, '#ffffff', s.theme === 'clean' ? 0.82 : 0.8));
  }
  document.body.classList.toggle('accent-surface', on);
  _tokenRules = null;   // the readable-colour pass re-reads the rules
}
/* A new look lands in one frame: with transitions paused while it is
   applied, no background can fade behind text that has already changed
   (2026-12-04: a button's text sat on its old background at 1.24 : 1 for
   0.15 s — the CI accessibility audit caught it). The pause ends after the
   next rendered frame; repeated calls (a slider) share one. */
let _themeSwapRaf = 0;
function pauseTransitionsForSwap() {
  const root = document.documentElement;
  root.classList.add('theme-swap');
  if (_themeSwapRaf) return;
  _themeSwapRaf = requestAnimationFrame(() => { _themeSwapRaf = requestAnimationFrame(() => { _themeSwapRaf = 0; root.classList.remove('theme-swap'); }); });
}
function applySettings(s) {
  pauseTransitionsForSwap();
  document.documentElement.style.setProperty('--msg-font-size', s.fontSize + 'px');
  document.documentElement.style.setProperty('--chat-max-width', (s.chatWidth || 980) + 'px');
  document.documentElement.style.setProperty('--app-font', FONT_STACKS[s.fontFamily] || FONT_STACKS.system);
  let styleEl = document.getElementById('dynamic-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `.bubble { max-width: ${s.bubbleWidth}% !important; }`;
  // Density via body class
  document.body.className = document.body.className.replace(/\bdensity-\S+\b/g, '').trim();
  document.body.classList.add('density-' + (s.density || 'normal'));
  // Theme: the surfaces (body.theme-*; Clean is built on Light, so its
  // body carries both classes and every light-theme contrast fix applies).
  const b = document.body, dark = s.theme === 'dark';
  b.classList.toggle('theme-bright', s.theme === 'bright');
  b.classList.toggle('theme-dark',   dark);
  b.classList.toggle('theme-light',  s.theme === 'light' || s.theme === 'clean');
  b.classList.toggle('theme-clean',  s.theme === 'clean');
  // Skin: the decoration only.
  b.classList.toggle('has-skin', s.skin === 'panda' || s.skin === 'pig');
  // Accent: the colour. A colour family on Light or Dark tints the surfaces
  // as its old combined theme did (body.theme-light.tint-bamboo …); any
  // other accent tints the header and your bubbles from its own colour.
  const pal = accentPal(s);
  const tint = pal.tint && (dark ? pal.tint.dark : s.theme === 'light' && pal.tint.light) ? s.accent : null;
  for (const k of ACCENT_KEYS) if (ACCENT_PALETTES[k].tint) b.classList.toggle('tint-' + k, k === tint);
  const acc = accentColours(s);
  document.documentElement.style.setProperty('--accent',        acc.a);
  document.documentElement.style.setProperty('--accent-2',      acc.b);
  document.documentElement.style.setProperty('--brand-green',   acc.a);
  document.documentElement.style.setProperty('--brand-green-2', acc.b);
  applyAccentSurfaces(s, tint, acc);

  applySkin(s);
  applyReadableColors();
  // Re-apply per-chat background (if any) — depends on chatMeta which is
  // per-chat, not on global settings.
  applyChatBackground();
}

/* Per-chat background: stored on chatMeta.customBg as a data URL. Applied
   to body.wp-custom + the CSS variable. Falls back to body.wp-default
   when no per-chat background is set. */
function applyChatBackground() {
  // Drop any existing wp-* classes
  document.body.className = document.body.className.replace(/\bwp-\S+\b/g, '').trim();
  const bg = safeImageSrc(state.chatMeta && state.chatMeta.customBg) || safeImageSrc(settings.globalBg);
  if (bg) {
    document.documentElement.style.setProperty('--wp-custom-image', cssUrl(bg));
    document.body.classList.add('wp-custom');
  } else {
    document.documentElement.style.removeProperty('--wp-custom-image');
    document.body.classList.add('wp-default');
  }
}

let settings = loadSettings();
/* Until the reader picks a theme, the viewer follows the device: a phone in
   dark mode opens it dark (2026-11-23 walk-through: a reader at night got a
   bright screen), and it changes with the device. A picked theme stays. */
const _darkScheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function deviceTheme(s) {
  return !s.themePicked && _darkScheme ? (_darkScheme.matches ? 'dark' : DEFAULT_SETTINGS.theme) : s.theme;
}
settings.theme = deviceTheme(settings);
applySettings(settings);
if (_darkScheme && _darkScheme.addEventListener) _darkScheme.addEventListener('change', () => {
  if (settings.themePicked) return;
  settings.theme = deviceTheme(settings);
  applySettings(settings);
  if ($('settings-modal').classList.contains('open')) syncAppearanceUI();
});

/* Activity logs were removed at Lai's request (L-10, Phase 1): a comfort
   tool should not keep a record of which chat someone opened and for how
   long. Older versions wrote that record to localStorage; it is the app's
   own usage log (not the user's chats or memories), so it is deleted here.
   Idempotent — a no-op once the key is gone. */
try { localStorage.removeItem('wa-viewer-activity-logs'); } catch (_) { /* storage blocked — nothing stored either */ }

/* Settings in pages (36): opens on the page it was left on in this visit,
   or on `page` ('reading', 'look', 'habits', 'data', 'about'). */
function openSettings(page) {
  showSettingsPage(page);
  syncSettingsUI();
  refreshPreviewLine();
  refreshKeptLine();
  refreshStorageHealth();
  $('settings-modal').classList.add('open');
  trapFocus($('settings-modal'));
}
/* Show the current `settings` in every Settings control (also after a
   backup import, L-12). */
function syncSettingsUI() {
  $('set-fontsize').value = settings.fontSize;
  $('set-fontsize-val').textContent = settings.fontSize + 'px';
  $('set-bubble-width').value = settings.bubbleWidth;
  $('set-bubble-width-val').textContent = settings.bubbleWidth + '%';
  $('set-chat-width').value = settings.chatWidth;
  $('set-chat-width-val').textContent = settings.chatWidth + 'px';
  $('set-density').value = settings.density || 'normal';
  $('set-font-family').value = FONT_STACKS[settings.fontFamily] ? settings.fontFamily : 'system';
  $('set-lightbox-locate').checked = !!settings.lightboxLocate;
  // New controls: language + auto-show search panel. Language is loaded
  // from CURRENT_LANG (which the i18n module owns), not from `settings`,
  // because the language toggle persists under its own LANG_KEY for
  // backward compatibility with the old top-bar button.
  if ($('set-language')) $('set-language').value = CURRENT_LANG;
  if ($('set-show-search-panel')) $('set-show-search-panel').checked = settings.showSearchPanel !== false;
  $('set-story-changes').checked = settings.storyChanges !== false;
  $('set-auto-copies').checked = settings.autoHideCopies !== false;
  $('set-resume').checked = settings.resumeReading !== false;
  $('set-keep-text').checked = settings.keepChatText !== false;
  // The three appearance choices, each marked in its own grid.
  syncAppearanceUI();
  $('clear-global-wp').style.display = settings.globalBg ? 'inline-block' : 'none';
}
function closeSettings() {
  releaseFocusFrom($('settings-modal'));
  $('settings-modal').classList.remove('open');
}

$('settings-btn').addEventListener('click', openSettings);
$('set-close').addEventListener('click', closeSettings);
$('settings-modal').addEventListener('click', e => {
  if (e.target.id === 'settings-modal') closeSettings();
});

/* Language toggle — top bar button, persists in localStorage. */
$('lang-btn').addEventListener('click', toggleLanguage);
// Apply translations once at startup so the page reflects the saved choice.
applyTranslations();

$('set-fontsize').addEventListener('input', e => {
  settings.fontSize = parseFloat(e.target.value);
  $('set-fontsize-val').textContent = settings.fontSize + 'px';
  applySettings(settings);
  saveSettings(settings);
});
$('set-bubble-width').addEventListener('input', e => {
  settings.bubbleWidth = parseInt(e.target.value, 10);
  $('set-bubble-width-val').textContent = settings.bubbleWidth + '%';
  applySettings(settings);
  saveSettings(settings);
});
$('set-chat-width').addEventListener('input', e => {
  settings.chatWidth = parseInt(e.target.value, 10);
  $('set-chat-width-val').textContent = settings.chatWidth + 'px';
  applySettings(settings);
  saveSettings(settings);
});
$('set-density').addEventListener('change', e => {
  settings.density = e.target.value;
  applySettings(settings);
  saveSettings(settings);
});
$('set-font-family').addEventListener('change', e => {
  settings.fontFamily = e.target.value;
  applySettings(settings);
  saveSettings(settings);
});
for (const [id, key] of [['set-doodle-density', 'doodleDensity'], ['set-doodle-line', 'doodleLine'], ['set-doodle-strength', 'doodleStrength']]) {
  $(id).addEventListener('change', e => { settings[key] = e.target.value; applySettings(settings); saveSettings(settings); });
}
/* Theme · Skin · Accent: three grids, one choice each; a click changes only
   its own setting. The skin tiles show the mascot in the current theme and
   accent; the pattern controls appear only with a skin. */
/* Says, under Theme, that it follows the device until one is picked. */
function syncThemeHint() {
  $('set-theme-follow').checked = !settings.themePicked;
}
/* "Follow this device's dark mode" (2026-11-29): off for a new reader — the
   viewer opens on Light + Panda + Bamboo (Lai: "a new person lands on the
   panda green page") — and on for anyone who chooses it. On: Dark while the
   device is dark, Light while it is not. */
$('set-theme-follow').addEventListener('change', e => {
  settings.themePicked = !e.target.checked;
  if (!settings.themePicked) settings.theme = deviceTheme(settings);
  applySettings(settings);
  saveSettings(settings);
  syncAppearanceUI();
});
function syncAppearanceUI() {
  syncThemeHint();
  for (const [grid, key] of [['wp-grid', 'theme'], ['skin-grid', 'skin'], ['accent-grid', 'accent']]) {
    $(grid).querySelectorAll('.theme-tile').forEach(t => {
      t.classList.toggle('active', t.dataset[key] === settings[key]);
    });
  }
  for (const el of $('skin-grid').querySelectorAll('.tt-mascot')) {
    const skin = el.parentNode.dataset.skin;
    el.innerHTML = skin === 'none' ? '' : mascotSVG(mascotLook({ ...settings, skin }), 34, false);
  }
  $('set-doodle-density').value = settings.doodleDensity || 'medium';
  $('set-doodle-line').value = settings.doodleLine || 'medium';
  $('set-doodle-strength').value = settings.doodleStrength || 'medium';
  $('doodle-row').hidden = settings.skin === 'none';
  const on = settings.accent === 'custom' ? null : $('accent-grid').querySelector(`[data-accent="${settings.accent}"]`);
  $('accent-now').textContent = on ? on.querySelector('.theme-tile-label').textContent : t('accent.custom') + ' ' + (settings.accentHex || '');
  $('set-accent-custom').value = settings.accentHex || '#3e7d5a';
  $('accent-custom-tile').classList.toggle('active', settings.accent === 'custom');
}
for (const [grid, key, valid] of [['wp-grid', 'theme', THEME_KEYS], ['skin-grid', 'skin', SKIN_KEYS], ['accent-grid', 'accent', ACCENT_KEYS]]) {
  $(grid).addEventListener('click', e => {
    const tile = e.target.closest('.theme-tile');
    if (!tile || !valid.includes(tile.dataset[key])) return;
    // Tapping a theme — even the one showing — makes it the reader's own:
    // from then on it no longer follows the device.
    if (key === 'theme' && !settings.themePicked) { settings.themePicked = true; saveSettings(settings); syncThemeHint(); }
    if (settings[key] === tile.dataset[key]) return;
    const v = tile.dataset[key];
    // The new look grows from the tile as a circle (44-motion.js; at once with motion off).
    motionReveal(() => {
      settings[key] = v;
      applySettings(settings);
      saveSettings(settings);
      syncAppearanceUI();
    }, e.clientX || undefined, e.clientY || undefined);
  });
}

/* Global Wallpaper Handlers */
$('set-global-wp').addEventListener('click', () => $('global-wp-file').click());
$('global-wp-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  // Same rules as a chat's own background (L-43: it had no limit and is
  // kept in localStorage, ~5 MB a site — a big photo silently wasn't kept).
  if (file.size > 8 * 1024 * 1024) { showCorrToast(t('alert.imageTooBig', { mb: 8 })); e.target.value = ''; return; }
  const dataUrl = await scaledJpeg(file, 1600);
  if (!dataUrl) return;
  settings.globalBg = dataUrl;
  applySettings(settings);
  if (!saveSettings(settings)) showCorrToast(t('alert.wallpaperNotKept'));
  $('clear-global-wp').style.display = 'inline-block';
});
$('clear-global-wp').addEventListener('click', () => {
  settings.globalBg = null;
  applySettings(settings);
  saveSettings(settings);
  $('global-wp-file').value = '';
  $('clear-global-wp').style.display = 'none';
});

/* Per-chat background uploader handler. Activated from the profile modal —
   stores the image on chatMeta.customBg and persists to IndexedDB. */
/* A picture as a JPEG data URL at most `max` px on its longer side (null if
   it can't be read as a picture). O(pixels), once per upload. */
function scaledJpeg(file, max) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = ev => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > max || h > max) {
          if (w > h) { h = Math.round(h * max / w); w = max; }
          else { w = Math.round(w * max / h); h = max; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}
async function handleChatBgUpload(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    showCorrToast(t('alert.imageTooBig', { mb: 8 }));
    return;
  }
  const dataUrl = await scaledJpeg(file, 1600);
  if (!dataUrl || !state.chatMeta) return;
  state.chatMeta.customBg = dataUrl;
  await dbPut(state.chatMeta);
  applyChatBackground();
  refreshChatBgPreview();
}

async function clearChatBg() {
  if (!state.chatMeta || !state.chatMeta.customBg) return;
  if (!confirm(t('confirm.removeBg'))) return;
  delete state.chatMeta.customBg;
  await dbPut(state.chatMeta);
  applyChatBackground();
  refreshChatBgPreview();
}

function refreshChatBgPreview() {
  const thumb = $('pm-bg-thumb');
  const clearBtn = $('pm-bg-clear');
  if (!thumb) return;
  const bg = safeImageSrc(state.chatMeta && state.chatMeta.customBg);
  if (bg) {
    thumb.classList.add('has-image');
    thumb.style.backgroundImage = cssUrl(bg);
    if (clearBtn) clearBtn.style.display = '';
  } else {
    thumb.classList.remove('has-image');
    thumb.style.backgroundImage = '';
    if (clearBtn) clearBtn.style.display = 'none';
  }
}
$('set-lightbox-locate').addEventListener('change', e => {
  settings.lightboxLocate = e.target.checked;
  saveSettings(settings);
});

/* Language select — moved here from the top-bar button. Reuses the
   existing setLanguage() so the LANG_KEY storage and re-render path
   behave exactly as before; the only change is the entry point. */
if ($('set-language')) {
  $('set-language').addEventListener('change', e => {
    setLanguage(e.target.value);
  });
}

/* "Show search results panel when typing" — the *only* way to disable
   the panel now that the top-bar toggle and the panel's × are gone.
   When unchecked we also close the panel immediately so the change is
   visible. When checked back on, the next keystroke (or the current
   query, if any) re-opens it via doSearch. */
/* Keep chat text on this device (32). Off: new chats are not kept; what is
   kept stays until its chat is removed from the list. */
$('set-keep-text').addEventListener('change', e => {
  settings.keepChatText = e.target.checked;
  saveSettings(settings);
  if (e.target.checked) keepOpenChatText();
  refreshKeptLine();
});
$('set-story-changes').addEventListener('change', e => {
  settings.storyChanges = e.target.checked;
  saveSettings(settings);
  if ($('analytics').classList.contains('open')) refreshAnalyticsBody();
});
if ($('set-show-search-panel')) {
  $('set-show-search-panel').addEventListener('change', e => {
    settings.showSearchPanel = e.target.checked;
    saveSettings(settings);
    if (!e.target.checked) {
      // User opted out — hide now. We don't set searchPanelUserClosed
      // because that flag was for the old per-session manual-close
      // behaviour; the setting itself is the source of truth.
      closeSearchPanel();
    } else {
      // User opted back in — if there's an active query with matches,
      // pop the panel open right away so the change feels immediate.
      const q = ($('search-input').value || '').trim();
      if (q && state.matches && state.matches.length) {
        renderSearchPanel(q);
        openSearchPanel();
      }
    }
  });
}

/* ---------- Storage health & gentle backup nudge (P2 #11) ---------- */
const BACKUP_META_KEY = 'wa_backup_meta';
function _loadBackupMeta() {
  try {
    const raw = localStorage.getItem(BACKUP_META_KEY);
    if (!raw) return { changes: 0, lastBackupAt: 0, lastNudgeAt: 0 };
    const p = JSON.parse(raw);
    return {
      changes: Number.isFinite(p.changes) && p.changes >= 0 ? p.changes : 0,
      lastBackupAt: Number.isFinite(p.lastBackupAt) ? p.lastBackupAt : 0,
      lastNudgeAt: Number.isFinite(p.lastNudgeAt) ? p.lastNudgeAt : 0,
    };
  } catch (_) {
    return { changes: 0, lastBackupAt: 0, lastNudgeAt: 0 };
  }
}
function _saveBackupMeta(m) {
  try { localStorage.setItem(BACKUP_META_KEY, JSON.stringify(m)); } catch (_) { /* ignore */ }
}
function noteBackupChange() {
  const m = _loadBackupMeta();
  m.changes = (m.changes || 0) + 1;
  _saveBackupMeta(m);
  maybeShowBackupNudge();
}
function markBackupDone() {
  const m = _loadBackupMeta();
  m.changes = 0;
  m.lastBackupAt = Date.now();
  _saveBackupMeta(m);
  const el = document.getElementById('backup-nudge-note');
  if (el) el.remove();
}
async function refreshStorageHealth() {
  const el = $('storage-health-line');
  if (!el) return;
  if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
    el.textContent = t('storage.unavailable');
    el.classList.remove('storage-health-ok');
    return;
  }
  try {
    const est = await navigator.storage.estimate();
    const persisted = typeof navigator.storage.persisted === 'function'
      ? await navigator.storage.persisted().catch(() => false)
      : false;
    const bytes = (est && typeof est.usage === 'number' && isFinite(est.usage)) ? est.usage : 0;
    const used = bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.round(bytes / 1024)} KB`;
    el.textContent = t(persisted ? 'storage.protected' : 'storage.temporary', { used });
    el.classList.toggle('storage-health-ok', !!persisted);
  } catch (_) {
    el.textContent = t('storage.unavailable');
    el.classList.remove('storage-health-ok');
  }
}
function maybeShowBackupNudge() {
  if (!state.messages || !state.messages.length) return;
  if (document.getElementById('backup-nudge-note')) return;
  if (typeof floatNote !== 'function') return;
  const m = _loadBackupMeta();
  if (m.changes < 20) return;
  if (Date.now() - (m.lastNudgeAt || 0) < 14 * 86400000) return;
  const note = document.createElement('div');
  note.className = 'media-note';
  note.id = 'backup-nudge-note';
  const msg = document.createElement('span');
  msg.textContent = t('storage.nudge', { n: m.changes.toLocaleString() });
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'note-act';
  saveBtn.textContent = t('storage.saveBackup');
  saveBtn.addEventListener('click', () => {
    note.remove();
    if ($('data-export')) $('data-export').click();
  });
  const laterBtn = document.createElement('button');
  laterBtn.type = 'button';
  laterBtn.className = 'note-dismiss';
  laterBtn.textContent = t('storage.later');
  laterBtn.addEventListener('click', () => {
    const cur = _loadBackupMeta();
    cur.lastNudgeAt = Date.now();
    _saveBackupMeta(cur);
    note.remove();
  });
  note.append(iconEl('download'), msg, saveBtn, laterBtn);
  floatNote(note);
}

/* ---------- Data export / import / clear ---------- */
$('data-export').addEventListener('click', async () => {
  try {
    const chats = await dbGetAll();
    const data = {
      type: 'whatsapp-viewer-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: loadSettings(),
      chats: chats,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatsapp-viewer-backup-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markBackupDone();
  } catch (err) {
    showCorrToast(t('alert.exportFailed', { msg: err.message }));
  }
});

$('data-import').addEventListener('click', () => $('data-import-file').click());
$('data-import-file').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';           // every path: the same file can be chosen again
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || data.type !== 'whatsapp-viewer-backup') {
      showCorrToast(t('alert.notBackup'));
      return;
    }
    const chats = Array.isArray(data.chats) ? data.chats : [];
    const chatCount = chats.length;
    if (!confirm(t('confirm.restore', { n: chatCount, s: chatCount === 1 ? '' : 's' }))) return;
    // Everything in the file is checked before it is stored or shown (L-11).
    const report = { dropped: 0 };
    if (data.settings) {
      settings = sanitizeSettings(data.settings, report);
      saveSettings(settings);
      applySettings(settings);
      syncSettingsUI();   // L-12: the open Settings dialog shows the import
    }
    let imported = 0, openChatImported = false;
    for (const raw of chats) {
      const meta = sanitizeChatMeta(raw, report);
      // Bookmarks are memories (rule 3): ones made since the backup stay;
      // where both have one, the newer stored one wins (test:review V5).
      if (meta) {
        const had = await dbGet(meta.chatId);
        if (had && had.bookmarks && typeof had.bookmarks === 'object') meta.bookmarks = { ...(meta.bookmarks || {}), ...had.bookmarks };
      }
      if (meta) { await dbPut(meta); imported++; if (state.messages.length && meta.chatId === state.chatId) openChatImported = true; }
    }
    await refreshRecentChats();
    // The open chat was in the backup: open it again from its own files so
    // the import shows now and its old copy in memory is gone (L-48). The
    // notice comes after (re-opening a chat closes any notice).
    if (openChatImported) { closeSettings(); await reopenCurrentChat(); }
    showCorrToast(t(report.dropped ? 'alert.importedSkipped' : 'alert.imported', { n: imported, dropped: report.dropped }));
  } catch (err) {
    showCorrToast(t('alert.importFailed', { msg: err.message }));
  }
});
/* Photos sent twice, hidden by themselves when sure (25-photo-copies.js). */
$('set-auto-copies').addEventListener('change', e => {
  settings.autoHideCopies = e.target.checked;
  saveSettings(settings);
});
/* Reopen a chat where it was last read (37). */
$('set-resume').addEventListener('change', e => {
  settings.resumeReading = e.target.checked;
  saveSettings(settings);
});
/* The palette's last swatch: any colour (the browser's own colour picker). */
$('set-accent-custom').addEventListener('input', e => {
  if (!HEX_RE.test(e.target.value)) return;
  settings.accent = 'custom';
  settings.accentHex = e.target.value.toLowerCase();
  applySettings(settings);
  saveSettings(settings);
  syncAppearanceUI();
});
$('accent-grid').addEventListener('keydown', e => {
  const tile = e.target.closest('.accent-tile[data-accent]');
  if (!tile || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  tile.click();
});
