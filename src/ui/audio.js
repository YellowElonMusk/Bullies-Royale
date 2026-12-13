// Bullies Royale — menu audio: music track (if the user dropped one in assets/audio/), a procedural infernal
// ambience fallback, and synthesised UI sound effects. Web Audio only; nothing is fetched until the first
// user gesture (iOS requires a gesture to start audio, and probing before it would log 404s at boot).
//
//   const audio = createAudio(ctx);
//   audio.unlock();            // call from inside a pointer/touch/click handler (idempotent)
//   audio.sfx('tap'|'whoosh'|'close'|'select'|'toggle'|'deny'|'fight');
//   audio.setMusic(v) / setSfx(v) / setMuted(b)   // persisted in localStorage via ctx.store
//   audio.state  -> { music, sfx, muted, unlocked, source: 'none'|'pending'|'file'|'ambience', track }
//
// Track lookup: assets/audio/manifest.json first ({"menu": "menu_theme.mp3"} names the track, {"menu": null} means
// "no track, play the ambience" — nothing else is fetched, so a build without music logs no 404s). Without a
// manifest: assets/audio/menu_theme.mp3, then .m4a, then .ogg (formats the browser cannot decode are skipped).
// Each candidate is probed with HEAD (GET with a 1-byte Range if the host refuses HEAD); the result is cached for
// the tab session so a quality-change reload does not probe again. The file streams through an <audio> element
// routed into Web Audio (MediaElementSource) so long tracks do not get decoded into RAM.
import { makeRng } from '../config.js';

const TRACK_BASE = 'assets/audio/menu_theme';
const MANIFEST = 'assets/audio/manifest.json';
const CANDIDATES = [
  { ext: 'mp3', mime: 'audio/mpeg' },
  { ext: 'm4a', mime: 'audio/mp4; codecs="mp4a.40.2"' },
  { ext: 'ogg', mime: 'audio/ogg; codecs="vorbis"' },
];
const CACHE_KEY = 'br.audio.track';
const FADE_IN = 2.6; // seconds
const AMBIENCE_LEVEL = 0.55; // ambience sits under the music volume slider, quieter than a real track

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const num = (s, d) => { const v = parseFloat(s); return Number.isFinite(v) ? clamp01(v) : d; };

// Session cache (sessionStorage can throw in private mode / sandboxed frames).
const session = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};

let trackLookup = null; // module-level promise: one probe per page
function findTrack() {
  if (trackLookup) return trackLookup;
  trackLookup = (async () => {
    const cached = session.get(CACHE_KEY);
    if (cached === 'none') return null;
    if (cached) return cached;
    if (location.protocol === 'file:') return null; // fetch is blocked on file://; the ambience still plays
    const probe = document.createElement('audio');
    // the manifest answers without probing: { "menu": "menu_theme.mp3" } or { "menu": null }
    const listed = await readManifest();
    if (listed !== undefined) {
      const url = listed && (!MIME_OF[listed.split('.').pop()] || probe.canPlayType(MIME_OF[listed.split('.').pop()])) ? `assets/audio/${listed}` : null;
      session.set(CACHE_KEY, url || 'none');
      return url;
    }
    for (const c of CANDIDATES) {
      if (!probe.canPlayType(c.mime)) continue;
      const url = `${TRACK_BASE}.${c.ext}`;
      if (await exists(url)) { session.set(CACHE_KEY, url); return url; }
    }
    session.set(CACHE_KEY, 'none');
    return null;
  })();
  return trackLookup;
}
const MIME_OF = Object.fromEntries(CANDIDATES.map((c) => [c.ext, c.mime]));
/** manifest.json's "menu" entry: a file name, null (no track), or undefined (no usable manifest: probe instead). */
async function readManifest() {
  try {
    const r = await fetch(MANIFEST, { cache: 'no-store' });
    if (!r.ok) return undefined;
    const j = await r.json();
    if (!j || !('menu' in j)) return undefined;
    return typeof j.menu === 'string' && /^[\w.-]+$/.test(j.menu) ? j.menu : null;
  } catch { return undefined; }
}
async function exists(url) {
  const okType = (r) => !/text\/html/i.test(r.headers.get('content-type') || ''); // SPA hosts answer 200 + index.html
  try {
    const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (r.ok) return okType(r);
    if (r.status !== 405 && r.status !== 501) return false;
  } catch { /* fall through to GET */ }
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
    return (r.ok || r.status === 206) && okType(r);
  } catch { return false; }
}

// A tiny silent WAV: playing it inside the gesture "blesses" the <audio> element on iOS, so the real track can
// start later (after the async probe) without another tap.
function silentWavUrl() {
  const n = 64, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

export function createAudio(ctx) {
  const store = ctx.store || { get: () => null, set() {} };
  const state = {
    music: num(store.get('br.audio.music'), 0.7),
    sfx: num(store.get('br.audio.sfx'), 0.8),
    muted: store.get('br.audio.muted') === '1',
    unlocked: false,
    source: 'none',
    track: null,
  };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(state));

  let ac = null, master, musicBus, sfxBus, duckGain, noiseBuf = null;
  let media = null, ambience = null, starting = false, hidden = document.hidden;
  const rng = makeRng(9001); // SFX micro-variation (deterministic sequence)

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ac = new AC({ latencyHint: 'interactive' }); } catch { try { ac = new AC(); } catch { return false; } }
    master = ac.createGain(); master.gain.value = state.muted ? 0 : 1;
    // Gentle bus compressor: keeps the FIGHT impact from clipping over a loud track.
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp).connect(ac.destination);
    duckGain = ac.createGain(); duckGain.connect(master);
    musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(duckGain);
    sfxBus = ac.createGain(); sfxBus.gain.value = state.sfx; sfxBus.connect(master);
    // 2 s of white noise, shared by every noise-based sound.
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0), r = makeRng(77);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    ac.onstatechange = () => { if (ac.state !== 'running' && !hidden) tryResume(); };
    return true;
  }
  function tryResume() { if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {}); }

  // Call from inside a user-gesture handler. Safe to call repeatedly.
  function unlock() {
    if (!ac && !build()) return;
    tryResume();
    if (!state.unlocked) {
      state.unlocked = true;
      // iOS: a zero-length buffer played inside the gesture fully unlocks the context on older versions.
      const b = ac.createBufferSource(); b.buffer = ac.createBuffer(1, 1, 22050); b.connect(ac.destination); b.start(0);
      media = new Audio();
      media.loop = true; media.preload = 'auto'; media.setAttribute('playsinline', ''); media.crossOrigin = 'anonymous';
      media.src = silentWavUrl();
      media.play().catch(() => {}); // blesses the element for the real track
      startMusic();
    }
  }

  async function startMusic() {
    if (starting) return; starting = true;
    state.source = 'pending'; notify();
    const url = await findTrack();
    let ok = false;
    if (url) {
      try {
        media.src = url;
        const node = ac.createMediaElementSource(media);
        node.connect(musicBus);
        await media.play();
        ok = true;
        state.source = 'file'; state.track = url.split('/').pop();
      } catch (e) { console.warn('[BR audio] track failed, using ambience:', e && e.message); }
    }
    if (!ok) { media.removeAttribute('src'); media.load(); startAmbience(); state.source = 'ambience'; }
    fadeMusic(state.music, FADE_IN);
    notify();
  }

  function fadeMusic(target, secs) {
    if (!ac) return;
    const g = musicBus.gain, now = ac.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target * (state.source === 'ambience' ? AMBIENCE_LEVEL : 1), now + secs);
  }

  // ---------- procedural infernal ambience: low drone + filtered-noise wind + distant crackle ----------
  function loopBuffer(seconds, fill) {
    const len = Math.floor(ac.sampleRate * seconds), buf = ac.createBuffer(1, len, ac.sampleRate);
    fill(buf.getChannelData(0), ac.sampleRate);
    const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; return s;
  }
  function lfo(freq, depth, target, type = 'sine') {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = depth; o.connect(g).connect(target); o.start(); return o;
  }
  function startAmbience() {
    if (ambience) return;
    const out = ac.createGain(); out.gain.value = 1; out.connect(musicBus);
    const nodes = [];
    // Drone: D1 sine + A1/D2 saws through a breathing low-pass.
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150; lp.Q.value = 0.9;
    const droneG = ac.createGain(); droneG.gain.value = 0.22; lp.connect(droneG).connect(out);
    for (const [f, type, g, det] of [[36.7, 'sine', 0.9, 0], [55, 'sawtooth', 0.22, -4], [73.4, 'sawtooth', 0.14, 6], [110.2, 'triangle', 0.05, 3]]) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = type; o.frequency.value = f; o.detune.value = det; og.gain.value = g; o.connect(og).connect(lp); o.start(); nodes.push(o);
    }
    nodes.push(lfo(0.06, 55, lp.frequency), lfo(0.13, 0.05, droneG.gain));
    // Wind: brownish noise (7.3 s loop) through two moving band-passes.
    const rW = makeRng(31);
    const wind = loopBuffer(7.3, (d) => { let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.985 + (rW() * 2 - 1) * 0.15; d[i] = b; } });
    const bp1 = ac.createBiquadFilter(); bp1.type = 'bandpass'; bp1.frequency.value = 420; bp1.Q.value = 0.9;
    const bp2 = ac.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 1300; bp2.Q.value = 3.2;
    const wg1 = ac.createGain(); wg1.gain.value = 0.32; const wg2 = ac.createGain(); wg2.gain.value = 0.05;
    wind.connect(bp1).connect(wg1).connect(out); wind.connect(bp2).connect(wg2).connect(out); wind.start();
    nodes.push(wind, lfo(0.045, 260, bp1.frequency), lfo(0.071, 500, bp2.frequency), lfo(0.09, 0.12, wg1.gain), lfo(0.033, 0.03, wg2.gain));
    // Distant crackle + the odd far-off industrial boom (11.1 s loop, co-prime with the wind) into a dark echo.
    const rC = makeRng(4242);
    const crackle = loopBuffer(11.1, (d, sr) => {
      for (let k = 0; k < 120; k++) { // embers popping
        const at = Math.floor(rC() * (d.length - sr * 0.05)), len = Math.floor(sr * (0.002 + rC() * 0.012)), amp = 0.15 + rC() * 0.55;
        for (let i = 0; i < len; i++) d[at + i] += (rC() * 2 - 1) * amp * (1 - i / len) ** 2;
      }
      for (const [tt, f] of [[2.4, 46], [7.9, 39]]) { // two far booms
        const at = Math.floor(tt * sr), len = Math.floor(sr * 1.6);
        for (let i = 0; i < len && at + i < d.length; i++) { const x = i / sr; d[at + i] += Math.sin(2 * Math.PI * f * x * (1 - x * 0.12)) * Math.exp(-x * 3.2) * 0.8; }
      }
    });
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35;
    const cg = ac.createGain(); cg.gain.value = 0.16;
    const echo = ac.createDelay(1.0); echo.delayTime.value = 0.31;
    const fb = ac.createGain(); fb.gain.value = 0.32; const dark = ac.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = 1400;
    crackle.connect(hp).connect(cg).connect(out);
    cg.connect(echo).connect(dark).connect(fb).connect(echo); dark.connect(out);
    crackle.start(); nodes.push(crackle);
    ambience = { out, nodes };
  }

  // ---------- UI sound effects (synthesised per call; a handful of nodes, garbage collected after stop) ----------
  function env(g, t0, a, peak, d) { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); }
  function noise(t0, dur, filterType, f0, f1, q, peak, attack = 0.004) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = filterType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ac.createGain(); env(g, t0, attack, peak, dur);
    s.connect(f).connect(g).connect(sfxBus); s.start(t0, rng() * 1.5); s.stop(t0 + attack + dur + 0.05);
  }
  function tone(t0, type, f0, f1, dur, peak, attack = 0.003) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ac.createGain(); env(g, t0, attack, peak, dur);
    o.connect(g).connect(sfxBus); o.start(t0); o.stop(t0 + attack + dur + 0.05);
  }
  function duck(depth, hold, release) {
    const g = duckGain.gain, now = ac.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(depth, now + 0.02); g.setValueAtTime(depth, now + hold); g.linearRampToValueAtTime(1, now + hold + release);
  }
  const SFX = {
    tap(t) { const v = 1 + (rng() - 0.5) * 0.06; tone(t, 'sine', 2300 * v, 1100 * v, 0.045, 0.22); noise(t, 0.02, 'highpass', 4000, 3000, 0.7, 0.12); },
    select(t) { tone(t, 'triangle', 660, 990, 0.09, 0.16); tone(t + 0.05, 'triangle', 990, 1320, 0.12, 0.12); noise(t, 0.05, 'bandpass', 2500, 5000, 1.5, 0.05); },
    toggle(t) { tone(t, 'square', 1500, 1200, 0.03, 0.06); },
    whoosh(t) { noise(t, 0.26, 'bandpass', 350, 3200, 1.2, 0.3, 0.06); },
    close(t) { noise(t, 0.2, 'bandpass', 2600, 380, 1.2, 0.24, 0.03); },
    deny(t) { tone(t, 'square', 190, 170, 0.07, 0.07); tone(t + 0.09, 'square', 150, 130, 0.1, 0.07); },
    fight(t) {
      duck(0.35, 0.25, 0.9);
      tone(t, 'sine', 150, 36, 0.55, 0.95, 0.002); // body
      noise(t, 0.3, 'lowpass', 5000, 300, 0.7, 0.55, 0.001); // crack
      for (const [ratio, g] of [[1, 0.09], [2.76, 0.05], [5.4, 0.03]]) tone(t + 0.01, 'triangle', 190 * ratio, 185 * ratio, 1.2, g, 0.002); // steel ring
      noise(t + 0.02, 0.9, 'bandpass', 900, 160, 0.8, 0.12, 0.02); // rumble tail
    },
  };
  function sfx(name) {
    if (!ac || ac.state !== 'running' || state.muted || state.sfx <= 0.001) return;
    const fn = SFX[name]; if (fn) fn(ac.currentTime + 0.005);
  }

  // ---------- settings ----------
  function setMusic(v) { state.music = clamp01(v); store.set('br.audio.music', state.music.toFixed(2)); if (state.source === 'file' || state.source === 'ambience') fadeMusic(state.music, 0.12); notify(); }
  function setSfx(v) { state.sfx = clamp01(v); store.set('br.audio.sfx', state.sfx.toFixed(2)); if (sfxBus) sfxBus.gain.setTargetAtTime(state.sfx, ac.currentTime, 0.03); notify(); }
  function setMuted(m) { state.muted = !!m; store.set('br.audio.muted', state.muted ? '1' : '0'); if (master) master.gain.setTargetAtTime(state.muted ? 0 : 1, ac.currentTime, 0.05); notify(); }

  // ---------- page visibility: fade + suspend when hidden, resume when back ----------
  function onVisibility() {
    hidden = document.hidden;
    if (!ac) return;
    const g = master.gain, now = ac.currentTime;
    if (hidden) {
      g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + 0.12);
      setTimeout(() => { if (document.hidden) { media?.pause(); ac.suspend().catch(() => {}); } }, 160);
    } else {
      tryResume();
      if (state.source === 'file') media.play().catch(() => {});
      g.cancelScheduledValues(now); g.setValueAtTime(0, now); g.linearRampToValueAtTime(state.muted ? 0 : 1, now + 0.6);
    }
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', () => { media?.pause(); });
  // iOS can leave the context 'interrupted' after a call or Siri; any later tap resumes it.
  const kick = () => { if (ac && ac.state !== 'running' && !document.hidden) { tryResume(); if (state.source === 'file') media.play().catch(() => {}); } };
  document.addEventListener('pointerdown', kick, true);

  return {
    state, unlock, sfx, setMusic, setSfx, setMuted,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
