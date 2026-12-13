// Bullies Royale — main-menu overlay (DOM inside #ui, styled by css/menu.css). Contract: createMenu(ctx) -> { update(dt,t) }
//
// States (data-state on .br-ui):
//   title    cinematic title card over the drone flythrough ("TAP TO ENTER THE RING", SKIP pill)
//   intro    after the first tap: compact logo top-left + SKIP; the flythrough keeps playing
//   menu     left column (logo, FIGHT!, ONLINE BRAWL, ROSTER, SETTINGS), player chip, currencies, match card, ticker
//   roster   roster panel (selecting a bully emits 'focusFighter' {id}; leaving emits {id:null})
//   settings settings panel (quality emits 'quality' {tier}; volumes, mute, FPS counter)
// Modal 'play' (FIGHT!) sits on top of 'menu'. A portrait rotate-device overlay is pure CSS (media query).
//
// Events: listens to 'phase' (drone|approach|ringside) and 'ready'; emits 'skip', 'play', 'quality', 'focusFighter'.
// Publishes ctx.ui.safeRect = {x0,y0,x1,y1} (fractions of the viewport): the part of the screen the HUD leaves free in
// the current state, re-measured on resize and on every state change. The camera composes the fight into it.
// The NOW FIGHTING plate collapses to a small live chip MATCH_COMPACT_AFTER seconds after the menu appears (scene
// time, so ?time= captures are deterministic) and re-expands whenever the menu is re-entered.
// Test params: ?ui=title|menu|roster|settings|play  (force a state), &fighter=<id> (roster pick), &safe=1 (simulate
// the iPhone 15 Pro landscape safe areas: 59 px left/right, 21 px bottom), &fps=1.
// update(dt,t) is allocation-free and only draws the ember canvases, the intro progress and the FPS counter.
import { ROSTER, TEAMS } from '../data/roster.js';
import { MENU_FIGHTERS, TIMELINE, makeRng } from '../config.js';
import { ICONS, FLAGS, PHONE } from './icons.js';
import { createAudio } from './audio.js';
import { createEmbers } from './embers.js';

// Placeholder profile until accounts exist (one place to wire real data later).
const PROFILE = { name: 'NEW BULLY', initials: 'NB', level: 1, xp: 40, xpNext: 100, lunchMoney: 500, rep: 10 };
const BUILD = 'MENU BUILD 0.1';
const STATES = ['title', 'intro', 'menu', 'roster', 'settings'];
const MATCH_COMPACT_AFTER = 6; // s in the menu before the NOW FIGHTING plate shrinks to a chip
const SAFE_PAD = 10; // px of breathing room between the HUD and the composed action
const ROLE_TAG = { qb: 'VARSITY QB', jock: 'LINEBACKER', bosozoku: 'BŌSŌZOKU', yakuza: 'YAKUZA' };
const STAT_KEYS = [['power', 'POWER'], ['speed', 'SPEED'], ['dirty', 'DIRTY'], ['taunt', 'TAUNT']];
const TICKER = [
  ['SEASON 0', "HELL'S ROOFTOP"],
  ['COMING SOON', 'Online brawls for up to 6 bullies'],
  ['TONIGHT', 'Team USA vs Team Japan, live on the roof'],
  ['RULING', 'Swirly Suplex declared "technically legal"'],
  ['NOTICE', 'Hall monitors banned from the rooftop'],
  ['REMINDER', 'Lunch money is non-refundable'],
];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const fmt = (n) => n.toLocaleString('en-US');

function logoHTML(size) {
  const w = 'BULLIES';
  const layers = ['glow', 'back', 'chroma lg-c1', 'chroma lg-c2', 'rim', 'fill', 'shine']
    .map((k) => `<span class="lg-l lg-${k}">${w}</span>`).join('');
  // 喧嘩上等 (kenka jōtō, "bring on the fight") as a red hanko stamp: read right column first, top to bottom.
  const stamp = size === 'xl' ? '<span class="lg-stamp" lang="ja" aria-hidden="true"><span>喧</span><span>嘩</span><span>上</span><span>等</span></span>' : '';
  return `<div class="br-logo br-logo--${size}" role="img" aria-label="Bullies Royale"><div class="lg-in">
    <div class="lg-main" aria-hidden="true">${layers}</div>
    <div class="lg-plate-wrap"><div class="lg-plate" aria-hidden="true"><span class="lg-plate-txt">Royale</span></div>${stamp}</div>
  </div></div>`;
}

function teamLine(team) {
  return MENU_FIGHTERS.filter((f) => f.team === team).map((f) => esc(ROSTER[f.id]?.short || f.id)).join(' &amp; ');
}

function fighterIds() { return MENU_FIGHTERS.map((f) => f.id).filter((id) => ROSTER[id]); }

function rosterCardsHTML() {
  return fighterIds().map((id, i) => {
    const r = ROSTER[id];
    return `<button class="br-card" data-id="${id}" data-team="${r.team}" style="--team:${hex(r.colors.primary)};--team2:${hex(r.colors.accent)};--i:${i}" aria-pressed="false">
      <span class="br-card-flag">${FLAGS[r.team] || ''}</span>
      <b class="br-card-name">${esc(r.short)}</b>
      <small class="br-card-role">${esc(ROLE_TAG[id] || r.archetype)}</small>
    </button>`;
  }).join('');
}

function dossierHTML(id) {
  const r = ROSTER[id];
  const stats = STAT_KEYS.map(([k, label]) => {
    const v = Math.max(0, Math.min(5, r.stats?.[k] ?? 0));
    let seg = '';
    for (let i = 0; i < 5; i++) seg += `<i class="${i < v ? 'on' : ''}"></i>`;
    return `<div class="br-stat"><span>${label}</span><span class="br-stat-bar" role="meter" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${v}" aria-label="${label}">${seg}</span><b>${v}</b></div>`;
  }).join('');
  const sigs = (r.signatures || []).map((s) => `<li>${esc(s)}</li>`).join('');
  return `<article class="br-dossier" data-id="${id}" style="--team:${hex(r.colors.primary)};--team2:${hex(r.colors.accent)}" hidden>
    <div class="br-dos-head">
      <span class="br-dos-flag">${FLAGS[r.team] || ''}</span>
      <div class="br-dos-names"><h3>${esc(r.short)}</h3><p>${esc(r.name)} <span>·</span> ${esc(r.archetype)}</p></div>
    </div>
    <p class="br-dos-tag">“${esc(r.tagline)}”</p>
    <div class="br-stats">${stats}</div>
    <div class="br-sigs"><span class="br-sigs-h">SIGNATURE MOVES</span><ul>${sigs}</ul></div>
  </article>`;
}

function tickerHTML() {
  const one = TICKER.map(([k, v]) => `<span class="br-tk-item"><b>${esc(k)}</b>${esc(v)}</span><i class="br-tk-sep"></i>`).join('');
  return `<div class="br-tk-track"><div class="br-tk-run">${one}</div><div class="br-tk-run" aria-hidden="true">${one}</div></div>`;
}

function buildDOM(ctx) {
  const usa = teamLine('USA'), jpn = teamLine('JPN');
  const xpPct = Math.round((PROFILE.xp / PROFILE.xpNext) * 100);
  return `
  <div class="br-title" aria-label="Title screen">
    <div class="br-title-scrim"></div>
    <div class="br-title-center">
      <div class="br-kicker"><i></i>SEASON 0 <span>·</span> HELL'S ROOFTOP<i></i></div>
      ${logoHTML('xl')}
      <div class="br-tap"><span class="br-tap-ln"></span><span class="br-tap-txt">TAP TO ENTER THE RING</span><span class="br-tap-ln"></span></div>
    </div>
    <canvas class="br-title-embers" aria-hidden="true"></canvas>
    <div class="br-title-foot">© BULLIES ROYALE <span>·</span> ${BUILD}</div>
  </div>

  <div class="br-scrim" aria-hidden="true"></div>
  <button class="br-skip br-edge" data-act="skip" aria-label="Skip intro"><span>SKIP</span>${ICONS.chevrons}<i class="br-skip-prog"></i></button>

  <div class="br-col">
    <div class="br-col-logo">${logoHTML('sm')}</div>
    <nav class="br-nav" aria-label="Main menu">
      <div class="br-fight-wrap" style="--i:0">
        <canvas class="br-fight-embers" aria-hidden="true"></canvas>
        <button class="br-btn br-btn--fight" data-act="fight">
          <span class="br-btn-ico">${ICONS.flame}</span>
          <span class="br-btn-txt"><b>FIGHT!</b><small>1v1 QUICK MATCH</small></span>
          <span class="br-btn-go">${ICONS.chevrons}</span>
        </button>
      </div>
      <button class="br-btn br-btn--locked br-edge" data-act="online" style="--i:1" aria-disabled="true">
        <span class="br-btn-ico">${ICONS.online}</span>
        <span class="br-btn-txt"><b>ONLINE BRAWL</b><span class="br-badge">UP TO 6 · SOON</span></span>
        <span class="br-btn-go">${ICONS.lock}</span>
      </button>
      <button class="br-btn br-edge" data-act="roster" style="--i:2">
        <span class="br-btn-ico">${ICONS.roster}</span>
        <span class="br-btn-txt"><b>ROSTER</b><small>USA VS JAPAN</small></span>
        <span class="br-btn-go">${ICONS.chevron}</span>
      </button>
      <button class="br-btn br-edge" data-act="settings" style="--i:3">
        <span class="br-btn-ico">${ICONS.gear}</span>
        <span class="br-btn-txt"><b>SETTINGS</b><small>VIDEO · AUDIO</small></span>
        <span class="br-btn-go">${ICONS.chevron}</span>
      </button>
    </nav>
  </div>

  <div class="br-top">
    <div class="br-fps" aria-hidden="true">-- FPS</div>
    <div class="br-cur br-cur--cash br-edge" title="Lunch Money"><span class="br-cur-ico">${ICONS.cash}</span><span class="br-cur-txt"><small>LUNCH MONEY</small><b>${fmt(PROFILE.lunchMoney)}</b></span></div>
    <div class="br-cur br-cur--rep br-edge" title="Rep"><span class="br-cur-ico">${ICONS.star}</span><span class="br-cur-txt"><small>REP</small><b>${fmt(PROFILE.rep)}</b></span></div>
    <div class="br-player br-edge">
      <span class="br-avatar"><span>${esc(PROFILE.initials)}</span></span>
      <span class="br-player-txt">
        <b>${esc(PROFILE.name)}</b>
        <span class="br-xp"><span class="br-lv">LV ${PROFILE.level}</span><span class="br-xp-bar" role="progressbar" aria-valuenow="${xpPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Experience"><i style="width:${xpPct}%"></i></span><small>${PROFILE.xp}/${PROFILE.xpNext} XP</small></span>
      </span>
    </div>
  </div>

  <div class="br-match br-edge" aria-label="Now fighting">
    <div class="br-match-head"><i class="br-live"></i><b>NOW FIGHTING</b><span>2v2 EXHIBITION · ROOFTOP RING</span></div>
    <div class="br-match-row">
      <span class="br-team br-team--usa">${FLAGS.USA}<b>${usa}</b></span>
      <span class="br-vs">VS</span>
      <span class="br-team br-team--jpn"><b>${jpn}</b>${FLAGS.JPN}</span>
    </div>
  </div>

  <div class="br-ticker" aria-label="News"><span class="br-tk-tag">HELL FM<i></i></span><div class="br-tk-view">${tickerHTML()}</div></div>

  <section class="br-panel br-roster br-edge" aria-label="Roster">
    <header class="br-panel-head">
      <button class="br-back" data-act="back" aria-label="Back">${ICONS.back}</button>
      <h2>ROSTER</h2>
      <span class="br-panel-sub">${esc(TEAMS.USA?.short || 'USA')} <i>VS</i> ${esc(TEAMS.JPN?.name?.replace(/^Team /, '') || 'Japan')}</span>
    </header>
    <div class="br-cards" role="tablist" aria-label="Bullies">${rosterCardsHTML()}</div>
    <div class="br-dossiers">${fighterIds().map(dossierHTML).join('')}</div>
  </section>
  <div class="br-nameplate" aria-hidden="true"><span class="br-np-team"></span><b class="br-np-name"></b></div>

  <section class="br-panel br-settings br-edge" aria-label="Settings">
    <header class="br-panel-head">
      <button class="br-back" data-act="back" aria-label="Back">${ICONS.back}</button>
      <h2>SETTINGS</h2>
      <span class="br-panel-sub">${BUILD}</span>
    </header>
    <div class="br-rows">
      <div class="br-row"><span class="br-row-ico">${ICONS.display}</span><span class="br-row-lbl">GRAPHICS<small>Reloads the scene</small></span>
        <div class="br-seg" role="radiogroup" aria-label="Graphics quality">
          <button data-tier="low" role="radio">LOW</button><button data-tier="med" role="radio">MED</button><button data-tier="high" role="radio">HIGH</button>
        </div></div>
      <div class="br-row"><span class="br-row-ico">${ICONS.music}</span><span class="br-row-lbl">MUSIC</span>
        <div class="br-slider" data-key="music" role="slider" tabindex="0" aria-label="Music volume" aria-valuemin="0" aria-valuemax="100"><span class="br-sl-track"><i class="br-sl-fill"></i></span><i class="br-sl-knob"></i></div><b class="br-val" data-val="music"></b></div>
      <div class="br-row"><span class="br-row-ico">${ICONS.sfx}</span><span class="br-row-lbl">SFX</span>
        <div class="br-slider" data-key="sfx" role="slider" tabindex="0" aria-label="Sound effects volume" aria-valuemin="0" aria-valuemax="100"><span class="br-sl-track"><i class="br-sl-fill"></i></span><i class="br-sl-knob"></i></div><b class="br-val" data-val="sfx"></b></div>
      <div class="br-row"><span class="br-row-ico">${ICONS.speakerOff}</span><span class="br-row-lbl">MUTE ALL<small>Music and effects</small></span><button class="br-toggle" data-key="muted" role="switch" aria-label="Mute all audio"><i></i></button></div>
      <div class="br-row"><span class="br-row-ico">${ICONS.gauge}</span><span class="br-row-lbl">SHOW FPS<small>Frame-rate chip, top right</small></span><button class="br-toggle" data-key="fps" role="switch" aria-label="Show FPS counter"><i></i></button></div>
    </div>
    <footer class="br-panel-foot"><span class="br-audio-note"></span></footer>
  </section>

  <div class="br-modal" role="dialog" aria-modal="true" aria-labelledby="br-play-h">
    <div class="br-modal-scrim" data-act="closeModal"></div>
    <div class="br-modal-card br-edge">
      <div class="br-hazard" aria-hidden="true"></div>
      <div class="br-modal-kicker">${ICONS.flame}FIGHT! <span>·</span> MATCHMAKING</div>
      <h2 id="br-play-h">1v1 QUICK MATCH</h2>
      <p class="br-modal-main">Gameplay arrives in the next build.</p>
      <p class="br-modal-sub">This build is the main-menu milestone. Grab a seat — the rooftop brawl keeps going.</p>
      <button class="br-btn br-btn--ok" data-act="closeModal"><span class="br-btn-txt"><b>BACK TO THE RING</b></span></button>
    </div>
  </div>

  <div class="br-toast" role="status" aria-live="polite"><span class="br-toast-ico">${ICONS.lock}</span><span class="br-toast-txt"></span></div>

  <div class="br-rotate" role="dialog" aria-label="Rotate your phone">
    <div class="br-rotate-in">
      ${logoHTML('sm')}
      <div class="br-rotate-phone">${PHONE}<span class="br-rotate-arc"></span></div>
      <h3>ROTATE YOUR PHONE</h3>
      <p>Bullies fight sideways — rotate your phone</p>
    </div>
  </div>`;
}

// Static UI noise tile (seeded), used as one background layer on the glass panels.
function makeNoise() {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d'), img = g.createImageData(96, 96), r = makeRng(1234);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() * 255; img.data[i] = v; img.data[i + 1] = v * 0.86; img.data[i + 2] = v * 0.8; img.data[i + 3] = 13 + r() * 12;
    }
    g.putImageData(img, 0, 0);
    return `url("${c.toDataURL('image/png')}")`;
  } catch { return 'none'; }
}

export function createMenu(ctx) {
  const params = ctx.params || {};
  const host = document.getElementById('ui') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ui' }));
  const root = document.createElement('div');
  root.className = 'br-ui';
  root.dataset.state = 'title';
  root.classList.add('q-' + (ctx.quality?.name || 'med'));
  const staticShot = !!(params.shot || params.freeze);
  if (staticShot) root.classList.add('br-static');
  if (params.safe === '1') root.classList.add('sim-safe');
  if (ctx.isIOS) root.classList.add('is-ios');
  root.innerHTML = buildDOM(ctx);
  root.style.setProperty('--noise', makeNoise());
  host.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.from(root.querySelectorAll(s));
  const audio = createAudio(ctx);
  const emit = (type, detail) => (ctx.emit ? ctx.emit(type, detail) : ctx.events?.dispatchEvent(new CustomEvent(type, { detail })));
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  // ---------------- state machine ----------------
  let state = 'title', modal = null, focusId = null, tapped = false, phase = null, phaseFromEvent = false;
  const forced = STATES.includes(params.ui) || params.ui === 'play' ? params.ui : null;
  try { phase = window.__BR?.stats?.().phase || null; } catch { phase = null; } // director's phase at creation

  function setState(next) {
    if (next === state) return;
    const prev = state;
    state = next;
    root.dataset.state = next;
    if (prev === 'roster' && next !== 'roster') { focusId = null; emit('focusFighter', { id: null }); updateNameplate(); }
    if (next === 'roster') selectFighter(focusId || params.fighter || fighterIds()[0], true);
    if (next === 'settings') syncSettings();
    measureSafe();
    fightEmbers.setActive(next === 'menu' && !reduced());
    titleEmbers.setActive(next === 'title' && !reduced());
  }
  function goMenu() {
    if (state === 'title') flyLogo(); // camera reached the ring before the first tap: logo still lands in its slot
    if (state === 'title' || state === 'intro') setState('menu');
  }
  function enterIntro() {
    if (state !== 'title') return;
    tapped = true;
    audio.unlock();
    audio.sfx('whoosh');
    if (phase === 'ringside') { flyLogo(); setState('menu'); return; }
    flyLogo();
    setState('intro');
  }
  function skip() {
    audio.unlock();
    audio.sfx('whoosh');
    emit('skip', {});
    if (state === 'title') flyLogo();
    setState('menu');
  }
  // The big title logo flies into the compact logo's slot (FLIP); CSS fades it out at the end of the move.
  function flyLogo() {
    const big = $('.br-title .br-logo'), small = $('.br-col-logo .br-logo');
    if (!big || !small || staticShot) return;
    const a = big.getBoundingClientRect(), b = small.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const s = b.width / a.width;
    big.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${s})`;
    big.classList.add('is-flying');
  }

  function openModal(name) {
    modal = name; root.dataset.modal = name;
    setTimeout(() => $('.br-modal .br-btn--ok')?.focus({ preventScroll: true }), 50);
  }
  function closeModal() { if (!modal) return; modal = null; delete root.dataset.modal; audio.sfx('close'); }

  // Toast: a callout beside the element that caused it (keeps the top-right chips and the logo clear);
  // without an anchor it drops in at the top centre of the open (right-hand) area.
  let toastTimer = 0;
  function toast(msg, icon = 'lock', anchor = null) {
    $('.br-toast-txt').textContent = msg;
    $('.br-toast-ico').innerHTML = ICONS[icon] || '';
    const t = $('.br-toast'), host = root.getBoundingClientRect();
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      t.style.left = `${Math.round(r.right - host.left + 12)}px`;
      t.style.top = `${Math.round(r.top - host.top + r.height / 2)}px`;
      t.classList.add('is-side');
    } else { t.style.left = ''; t.style.top = ''; t.classList.remove('is-side'); }
    t.classList.remove('is-on'); void t.offsetWidth; t.classList.add('is-on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
  }

  // ---------------- roster ----------------
  function selectFighter(id, quiet) {
    if (!ROSTER[id]) id = fighterIds()[0];
    focusId = id;
    $$('.br-card').forEach((c) => { const on = c.dataset.id === id; c.classList.toggle('is-sel', on); c.setAttribute('aria-pressed', on); });
    $$('.br-dossier').forEach((d) => { d.hidden = d.dataset.id !== id; });
    emit('focusFighter', { id });
    if (!quiet) audio.sfx('select');
    updateNameplate();
  }
  function updateNameplate() {
    const np = $('.br-nameplate'), r = focusId && ROSTER[focusId];
    np.classList.toggle('has-one', !!r);
    if (!r) return;
    np.style.setProperty('--team', hex(r.colors.primary));
    np.style.setProperty('--team2', hex(r.colors.accent));
    $('.br-np-team').innerHTML = `${FLAGS[r.team] || ''}${esc(TEAMS[r.team]?.name || r.team)}`;
    const name = $('.br-np-name');
    name.textContent = r.short;
    name.classList.remove('is-in'); void name.offsetWidth; name.classList.add('is-in');
  }

  // ---------------- settings ----------------
  let fpsOn = params.fps === '1' || ctx.store?.get('br.ui.fps') === '1';
  function syncSettings() {
    const cur = ctx.quality?.name || 'med';
    $$('.br-seg button').forEach((b) => { const on = b.dataset.tier === cur; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on); });
    for (const key of ['music', 'sfx']) {
      const v = audio.state[key], el = $(`.br-slider[data-key="${key}"]`);
      el.style.setProperty('--v', v.toFixed(3));
      el.setAttribute('aria-valuenow', Math.round(v * 100));
      $(`.br-val[data-val="${key}"]`).textContent = Math.round(v * 100);
    }
    setToggle('muted', audio.state.muted);
    setToggle('fps', fpsOn);
    const src = audio.state.source;
    $('.br-audio-note').textContent =
      src === 'file' ? `NOW PLAYING · ${audio.state.track}` :
      src === 'ambience' ? 'NOW PLAYING · HELLFIRE AMBIENCE (add assets/audio/menu_theme.mp3 for the soundtrack)' :
      src === 'pending' ? 'LOADING AUDIO…' : 'AUDIO STARTS ON YOUR FIRST TAP';
  }
  function setToggle(key, on) {
    const b = $(`.br-toggle[data-key="${key}"]`);
    b.classList.toggle('is-on', !!on); b.setAttribute('aria-checked', !!on);
  }
  audio.onChange(() => { if (state === 'settings') syncSettings(); });

  function pickTier(tier) {
    if (tier === (ctx.quality?.name || 'med')) return;
    $$('.br-seg button').forEach((b) => b.classList.toggle('is-pending', b.dataset.tier === tier));
    toast(`APPLYING ${tier.toUpperCase()} QUALITY…`, 'display', $('.br-seg'));
    ctx.store?.set('br.ui.resume', JSON.stringify({ state: 'settings', at: Date.now() }));
    setTimeout(() => emit('quality', { tier }), 450); // main.js stores it and reloads
  }

  // Custom slider (pointer capture; also keyboard arrows).
  function bindSlider(el) {
    const key = el.dataset.key;
    const set = (v) => { (key === 'music' ? audio.setMusic : audio.setSfx)(v); syncSettings(); };
    const fromX = (x) => { const r = el.getBoundingClientRect(); return (x - r.left - 10) / Math.max(1, r.width - 20); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); audio.unlock(); el.setPointerCapture?.(e.pointerId); el.classList.add('is-drag'); set(fromX(e.clientX));
    });
    el.addEventListener('pointermove', (e) => { if (el.classList.contains('is-drag')) set(fromX(e.clientX)); });
    const end = () => { if (!el.classList.contains('is-drag')) return; el.classList.remove('is-drag'); if (key === 'sfx') audio.sfx('tap'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    el.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.05 : 0;
      if (d) { e.preventDefault(); set(audio.state[key] + d); }
    });
  }
  $$('.br-slider').forEach(bindSlider);

  // ---------------- input: fast taps via pointer events ----------------
  // pointerdown arms the element (pressed look), pointerup inside it fires. Keyboard 'click' (detail 0) also fires.
  function onTap(el, fn) {
    let armed = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      armed = true; el.classList.add('is-down'); audio.unlock();
    });
    const disarm = () => { armed = false; el.classList.remove('is-down'); };
    el.addEventListener('pointerup', (e) => {
      if (!armed) return; disarm();
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return;
      glitch(el); fn(e);
    });
    el.addEventListener('pointerleave', disarm); el.addEventListener('pointercancel', disarm);
    el.addEventListener('click', (e) => { if (e.detail === 0) { glitch(el); fn(e); } });
  }
  function glitch(el) { el.classList.remove('is-glitch'); void el.offsetWidth; el.classList.add('is-glitch'); setTimeout(() => el.classList.remove('is-glitch'), 260); }

  const ACTIONS = {
    skip,
    fight() { audio.sfx('fight'); emit('play', {}); openModal('play'); },
    online() { audio.sfx('deny'); toast('ONLINE BRAWLS · UP TO 6 BULLIES · COMING SOON', 'lock', $('[data-act=online]')); },
    roster() { audio.sfx('whoosh'); setState('roster'); },
    settings() { audio.sfx('whoosh'); setState('settings'); },
    back() { audio.sfx('close'); setState('menu'); },
    closeModal,
  };
  $$('[data-act]').forEach((el) => onTap(el, () => ACTIONS[el.dataset.act]?.()));
  $$('.br-card').forEach((el) => onTap(el, () => selectFighter(el.dataset.id)));
  $$('.br-seg button').forEach((el) => onTap(el, () => { audio.sfx('toggle'); pickTier(el.dataset.tier); }));
  $$('.br-toggle').forEach((el) => onTap(el, () => {
    audio.sfx('toggle');
    if (el.dataset.key === 'muted') audio.setMuted(!audio.state.muted);
    else { fpsOn = !fpsOn; ctx.store?.set('br.ui.fps', fpsOn ? '1' : '0'); root.classList.toggle('show-fps', fpsOn); }
    syncSettings();
  }));
  // Title: the whole card is the tap target.
  $('.br-title').addEventListener('pointerup', (e) => { if (!e.target.closest('[data-act]')) enterIntro(); });
  $('.br-title').addEventListener('click', (e) => { if (e.detail === 0) enterIntro(); });
  // Unlock audio on the very first gesture anywhere (iOS needs a gesture; some versions only accept touchend/click).
  const unlockOnce = () => { audio.unlock(); if (audio.state.unlocked) for (const t of ['pointerup', 'touchend', 'click', 'keydown']) document.removeEventListener(t, unlockOnce, true); };
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(t, unlockOnce, true);
  // No pinch / double-tap zoom on the HUD (iOS ignores user-scalable=no).
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Backspace') {
      if (modal) closeModal(); else if (state === 'roster' || state === 'settings') ACTIONS.back();
    } else if ((e.key === 'Enter' || e.key === ' ') && state === 'title') { e.preventDefault(); enterIntro(); }
  });

  // ---------------- events from the scene ----------------
  ctx.events?.addEventListener('phase', (e) => {
    phaseFromEvent = true;
    phase = e.detail?.phase || null;
    if (phase === 'ringside' && forced !== 'title') goMenu();
  });
  const onReady = () => {
    document.getElementById('boot')?.classList.add('done');
    root.classList.add('is-live');
    resizeCanvases();
  };
  if (window.__BR?.ready) onReady(); else ctx.events?.addEventListener('ready', onReady, { once: true });

  // ---------------- action-safe rectangle for the camera ----------------
  // The free rectangle right of the left column / panel, below the top chips, above the bottom plates. Hidden
  // elements still have layout, so title/intro publish the menu's layout (where the action will sit once it shows).
  const safeRect = { x0: 0.395, y0: 0.12, x1: 0.945, y1: 0.76 };
  ctx.ui = Object.assign(ctx.ui || {}, { safeRect });
  const box = (sel) => { const el = $(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  function measureSafe() {
    const host = root.getBoundingClientRect();
    const W = host.width, H = host.height;
    if (!(W > 0 && H > 0)) return;
    let left = 0, top = 0, right = W, bottom = H;
    const panel = state === 'roster' ? box('.br-roster') : state === 'settings' ? box('.br-settings') : null;
    const lefts = panel ? [panel] : [box('.br-nav'), box('.br-col-logo')];
    for (const r of lefts) if (r) left = Math.max(left, r.right - host.left);
    const tops = panel ? [box('.br-player')] : [box('.br-top'), box('.br-skip')];
    for (const r of tops) if (r && r.right - host.left > left) top = Math.max(top, r.bottom - host.top);
    const bottoms = state === 'roster' ? [box('.br-nameplate')] : panel ? [] : [box('.br-match'), box('.br-ticker')];
    for (const r of bottoms) if (r && r.right - host.left > left) bottom = Math.min(bottom, r.top - host.top);
    right = Math.min(right, W - SAFE_PAD);
    safeRect.x0 = Math.min(0.7, (left + SAFE_PAD) / W);
    safeRect.y0 = Math.min(0.4, (top + SAFE_PAD * 0.5) / H);
    safeRect.x1 = Math.max(safeRect.x0 + 0.25, right / W);
    safeRect.y1 = Math.max(safeRect.y0 + 0.3, (bottom - SAFE_PAD * 0.5) / H);
  }
  if (window.ResizeObserver) new ResizeObserver(() => measureSafe()).observe(root);
  addEventListener('resize', measureSafe);
  document.fonts?.ready?.then(measureSafe).catch(() => {});

  // ---------------- NOW FIGHTING plate: full for a few seconds, then a small live chip ----------------
  const matchEl = $('.br-match');
  let menuSince = -1, compact = false;
  function setCompact(on) {
    if (on === compact) return;
    compact = on;
    matchEl.classList.toggle('is-compact', on);
    measureSafe();
  }

  // ---------------- canvases ----------------
  const fightEmbers = createEmbers($('.br-fight-embers'), { count: 28, seed: 11, rise: 1.1, spread: 0.9, size: 1.0, from: 0.7 });
  const titleEmbers = createEmbers($('.br-title-embers'), { count: 34, seed: 23, rise: 0.55, spread: 2.2, size: 0.8 });
  const reduced = () => !!reduceMotion?.matches;
  function resizeCanvases() { fightEmbers.resize(); titleEmbers.resize(); }
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(resizeCanvases);
    ro.observe($('.br-fight-embers')); ro.observe($('.br-title-embers'));
  } else addEventListener('resize', resizeCanvases);

  // ---------------- initial state ----------------
  let resume = null;
  try { resume = JSON.parse(ctx.store?.get('br.ui.resume') || 'null'); } catch { resume = null; }
  if (resume) ctx.store?.set('br.ui.resume', '');
  const resumeState = resume && Date.now() - resume.at < 30000 ? resume.state : null;
  const start = forced || resumeState || (phase === 'ringside' ? 'menu' : 'title');
  root.classList.toggle('show-fps', fpsOn);
  if (start === 'title') {
    state = 'title'; root.dataset.state = 'title';
  } else if (start === 'intro') {
    state = 'intro'; root.dataset.state = 'intro'; tapped = true;
  } else {
    if (phase !== 'ringside') emit('skip', {}); // forced/resumed straight into the menu: bring the camera to the ring
    state = 'title';
    setState(start === 'play' ? 'menu' : start);
    if (start === 'play') { emit('play', {}); openModal('play'); }
  }
  fightEmbers.setActive(state === 'menu' && !reduced());
  titleEmbers.setActive(state === 'title' && !reduced());
  measureSafe();

  // ---------------- per-frame ----------------
  // Intro progress (under SKIP) is a paused Web Animation scrubbed by currentTime: no strings built per frame.
  const prog = $('.br-skip-prog'), fpsEl = $('.br-fps');
  const progAnim = prog.animate?.([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: TIMELINE.approachEnd * 1000, fill: 'both' });
  progAnim?.pause();
  const FPS_TXT = Array.from({ length: 241 }, (_, i) => `${i} FPS`); // precomputed labels
  let fpsFrames = 0, fpsT0 = performance.now();
  function update(dt, t) {
    if (state === 'menu') {
      if (menuSince < 0) menuSince = t;
      setCompact(t - menuSince >= MATCH_COMPACT_AFTER);
    } else if (menuSince >= 0) { menuSince = -1; setCompact(false); }
    // Fallback when the camera director never reports a phase: follow the configured timeline.
    if (!phaseFromEvent && phase !== 'ringside' && t >= TIMELINE.approachEnd && forced !== 'title' && (state === 'title' || state === 'intro')) {
      phase = 'ringside'; goMenu();
    }
    if (state === 'title' || state === 'intro') {
      if (progAnim) progAnim.currentTime = Math.min(TIMELINE.approachEnd, Math.max(0, t)) * 1000;
      if (titleEmbers.active) titleEmbers.draw(t);
    } else if (fightEmbers.active) fightEmbers.draw(t);
    if (fpsOn) {
      fpsFrames++;
      const now = performance.now();
      if (now - fpsT0 >= 500) { fpsEl.textContent = FPS_TXT[Math.min(240, Math.round((fpsFrames * 1000) / (now - fpsT0)))]; fpsFrames = 0; fpsT0 = now; }
    }
  }
  return { update };
}
