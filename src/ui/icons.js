// Bullies Royale — inline SVG icons and flags for the menu UI (original drawings, no icon fonts, no network).
// Every icon is a 24x24 viewBox drawn with `currentColor`, so CSS colours it. Flags are drawn rather than
// emoji: emoji flags render as letters on some platforms and their style cannot be matched to the HUD.

const svg = (body, extra = '') =>
  `<svg class="br-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${extra}>${body}</svg>`;
const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter" stroke-linecap="square"';

export const ICONS = {
  // Hellfire flame (FIGHT!).
  flame: svg(`<path fill="currentColor" d="M12.6 1.8c.9 3.4 4.9 5.4 4.9 10.6A5.6 5.6 0 0 1 12 18.6a5.6 5.6 0 0 1-5.6-5.8c0-2.4 1.1-3.9 2.3-5 .1 1.8.9 3 2.1 3.5-.6-3.4.4-6.6 1.8-9.5Z"/>
    <path fill="currentColor" opacity=".55" d="M12 22.4c-3.4 0-6-1-6-2.3s2.6-1.9 6-1.9 6 .6 6 1.9-2.6 2.3-6 2.3Z"/>`),
  // Globe with a signal arc (ONLINE BRAWL).
  online: svg(`<circle cx="12" cy="12" r="8.2" ${stroke}/><path ${stroke} d="M3.8 12h16.4M12 3.8c-2.6 2.4-3.6 5.2-3.6 8.2s1 5.8 3.6 8.2M12 3.8c2.6 2.4 3.6 5.2 3.6 8.2s-1 5.8-3.6 8.2"/>`),
  // Two bullies, shoulder to shoulder (ROSTER).
  roster: svg(`<circle cx="8.5" cy="7.6" r="3.3" ${stroke}/><path ${stroke} d="M2.6 20.2c.4-3.9 2.7-6 5.9-6s5.5 2.1 5.9 6"/>
    <path ${stroke} d="M15.2 4.6a3.3 3.3 0 0 1 0 6.2M17 14.5c2.4.6 4 2.6 4.4 5.7"/>`),
  // Cog drawn with a dashed thick stroke for the teeth (SETTINGS).
  gear: svg(`<circle cx="12" cy="12" r="8.1" fill="none" stroke="currentColor" stroke-width="3.4" stroke-dasharray="3.15 3.21"/>
    <circle cx="12" cy="12" r="5.6" ${stroke}/><circle cx="12" cy="12" r="1.9" fill="currentColor"/>`),
  lock: svg(`<rect x="5" y="10.5" width="14" height="10" fill="currentColor"/><path ${stroke} d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>
    <rect x="11" y="13.6" width="2" height="3.8" fill="#12040a"/>`),
  star: svg(`<path fill="currentColor" d="m12 2.6 2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9Z"/>`),
  // Folded banknote (Lunch Money).
  cash: svg(`<path fill="currentColor" d="M2 6.5h20v11H2z" opacity=".95"/><path fill="#1b0b02" d="M4.4 8.6h15.2v6.8H4.4z" opacity=".55"/>
    <circle cx="12" cy="12" r="2.6" fill="currentColor"/><path fill="#1b0b02" d="M11.4 10.6h1.2v2.8h-1.2z"/>`),
  back: svg(`<path ${stroke} stroke-width="2.6" d="M14.5 5 7.5 12l7 7"/>`),
  close: svg(`<path ${stroke} stroke-width="2.6" d="m6 6 12 12M18 6 6 18"/>`),
  chevrons: svg(`<path fill="currentColor" d="m4 5 7 7-7 7V5Zm9 0 7 7-7 7V5Z"/>`),
  chevron: svg(`<path fill="currentColor" d="m8 4.5 8 7.5-8 7.5V4.5Z"/>`),
  speaker: svg(`<path fill="currentColor" d="M3 9h4l5.5-4.5v15L7 15H3z"/><path ${stroke} d="M16 8.5c1.2 1 1.8 2.2 1.8 3.5s-.6 2.5-1.8 3.5M18.8 6c2 1.7 3 3.7 3 6s-1 4.3-3 6"/>`),
  speakerOff: svg(`<path fill="currentColor" d="M3 9h4l5.5-4.5v15L7 15H3z"/><path ${stroke} d="m16 9 5.5 6m0-6L16 15"/>`),
  music: svg(`<path fill="currentColor" d="M9 4.5 20 2.5v13a3 3 0 1 1-2-2.8V7.1l-7 1.3v9.1A3 3 0 1 1 9 14.7Z"/>`),
  sfx: svg(`<path fill="currentColor" d="M13 2 5 13.5h5.5L9.5 22 19 9.5h-5.6Z"/>`),
  display: svg(`<rect x="2.5" y="4" width="19" height="12.5" ${stroke}/><path ${stroke} d="M8 20.5h8M12 16.5v4"/>`),
  gauge: svg(`<path ${stroke} d="M3.6 17.5a9 9 0 1 1 16.8 0"/><path fill="currentColor" d="m12.9 13.2-1.8-1.1 5.6-5.9Z"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/>`),
  belt: svg(`<path fill="currentColor" d="M1.5 9h4l2-2.5h9l2 2.5h4v6h-4l-2 2.5h-9l-2-2.5h-4Z" opacity=".9"/><circle cx="12" cy="12" r="3.2" fill="#12040a"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>`),
};

// Phone outline for the rotate-device overlay (portrait 40x64 body, drawn in a 64x64 box).
export const PHONE = `<svg class="br-phone" viewBox="0 0 64 64" aria-hidden="true">
  <rect x="18" y="4" width="28" height="56" rx="6" fill="rgba(255,60,30,.08)" stroke="currentColor" stroke-width="2.4"/>
  <rect x="27" y="8" width="10" height="3" rx="1.5" fill="currentColor"/>
  <rect x="22" y="14" width="20" height="38" rx="1.5" fill="currentColor" opacity=".16"/>
  <path d="M26 30l6-6 6 6M32 24v13" fill="none" stroke="currentColor" stroke-width="2" opacity=".75"/>
</svg>`;

// Flags (3:2 boxes). US: 13 stripes, canton with a dot field. JP: white field, centred red disc (r = 3/10 height).
function usFlag() {
  let stripes = '';
  for (let i = 0; i < 13; i += 2) stripes += `<rect y="${(i * 20) / 13}" width="30" height="${20 / 13}" fill="#b22234"/>`;
  let stars = '';
  for (let r = 0; r < 5; r++) for (let c = 0; c < (r % 2 ? 4 : 5); c++) {
    stars += `<circle cx="${1.3 + c * 2.4 + (r % 2 ? 1.2 : 0)}" cy="${1.15 + r * 1.95}" r=".45" fill="#fff"/>`;
  }
  return `<svg class="br-flag" viewBox="0 0 30 20" aria-label="United States"><rect width="30" height="20" fill="#fff"/>${stripes}<rect width="12" height="${(20 * 7) / 13}" fill="#3c3b6e"/>${stars}</svg>`;
}
const jpFlag = () => `<svg class="br-flag" viewBox="0 0 30 20" aria-label="Japan"><rect width="30" height="20" fill="#f4f2ee"/><circle cx="15" cy="10" r="6" fill="#bc002d"/></svg>`;

export const FLAGS = { USA: usFlag(), JPN: jpFlag() };
