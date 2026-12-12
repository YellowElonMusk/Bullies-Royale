// Bullies Royale — the rooftop deck around the ring: wet concrete pavers with puddles (MeshPhysical with
// roughness + clearcoat-roughness maps so neon/fire reflect via scene.environment), crowd barricades with
// LED fascia, announce table with steel chairs, fire-barrel braziers, HVAC units, steaming vents, cable runs,
// LED totems, a water tank. Dense near the ring, cheap at the edges. All static geometry goes into the shared
// kit batches (props / metal / glow / screens) — this file adds only the deck plane draw call.
import * as THREE from 'three';
import { rodBetween } from './geo.js';
import { makeDeckTextures, SCREEN_RECT } from './textures.js';
import { addScreen } from './screens.js';
import { RIG } from './rig.js';

export function buildRooftop(ctx, kit, rng) {
  const { layout, quality, renderer } = ctx;
  const { ROOF_Y, TOWER, RING, PALETTE } = layout;
  const { props, metal, glow, glows, flames, vents, screen, group, pools } = kit;
  const D = TOWER.deckSize / 2;
  const ringOuter = RING.inner / 2 + RING.apron;

  // ---------------------------------------------------------------- deck surface
  const deckTex = makeDeckTextures(renderer, quality.name === 'low' ? 512 : 1024, rng, TOWER.deckSize, ringOuter);
  const deckMat = new THREE.MeshPhysicalMaterial({
    map: deckTex.map,
    roughnessMap: deckTex.rough, roughness: 1.0,
    metalness: 0.0,
    clearcoat: 1.0, clearcoatMap: deckTex.rough, clearcoatRoughness: 1.0, clearcoatRoughnessMap: deckTex.rough,
    envMapIntensity: 1.0,
  });
  const deckGeo = new THREE.PlaneGeometry(TOWER.deckSize - 0.4, TOWER.deckSize - 0.4);
  deckGeo.rotateX(-Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, ROOF_Y, 0);
  deck.receiveShadow = true;
  deck.name = 'arena.deck';
  group.add(deck);

  // ---------------------------------------------------------------- crowd barricades with LED fascia
  const B = 12.2, segLen = 2.0, barH = 1.12;
  const gapX = 2.2; // entrance gap on +X
  for (let side = 0; side < 4; side++) {
    const nx = [0, 1, 0, -1][side], nz = [-1, 0, 1, 0][side];
    const n = Math.round((B * 2) / segLen);
    for (let k = 0; k < n; k++) {
      const c = -B + segLen * (k + 0.5);
      if (nx === 1 && Math.abs(c) < gapX) continue;
      const x = nx ? nx * B : c, z = nz ? nz * B : c;
      const rot = nx ? Math.PI / 2 : 0;
      props.box(segLen - 0.06, barH - 0.12, 0.32, x, ROOF_Y + (barH - 0.12) / 2 + 0.06, z, 0x121115, 1, rot);
      metal.box(segLen - 0.02, 0.06, 0.4, x, ROOF_Y + barH - 0.03, z, 0x5a5a62, 1, rot);
      metal.box(0.5, 0.06, 0.7, x - (nx ? 0 : (segLen / 2 - 0.3)), ROOF_Y + 0.03, z - (nx ? (segLen / 2 - 0.3) : 0), 0x3a3a40, 1, rot);
      // inward-facing LED fascia (scrolling ticker), one long strip per segment
      const inward = Math.atan2(-nx, -nz);
      addScreen(screen, segLen - 0.14, 0.3, [x - nx * 0.17, ROOF_Y + barH - 0.24, z - nz * 0.17], inward, SCREEN_RECT.ticker, 1, 0.035, 1);
    }
  }

  // ---------------------------------------------------------------- announce table + steel chairs (-X ringside)
  {
    const tx = -8.4, tz = 0.4, tl = 4.2, td = 0.85, th = 0.78;
    props.box(td, 0.06, tl, tx, ROOF_Y + th, tz, 0x1a1a1e);
    props.box(td - 0.1, th - 0.06, tl - 0.1, tx, ROOF_Y + (th - 0.06) / 2, tz, 0x0e0d10);
    addScreen(screen, tl - 0.3, th - 0.22, [tx + td / 2 + 0.01, ROOF_Y + th / 2 + 0.02, tz], Math.PI / 2, SCREEN_RECT.logo, 2);
    for (let k = -1; k <= 1; k++) {
      // monitors
      props.box(0.08, 0.34, 0.52, tx - 0.15, ROOF_Y + th + 0.23, tz + k * 1.3, 0x101012);
      glow.box(0.02, 0.28, 0.46, tx - 0.1, ROOF_Y + th + 0.23, tz + k * 1.3, 0x8ab0ff, 0.9);
      // headset mic + laptop glow
      props.box(0.32, 0.02, 0.24, tx + 0.15, ROOF_Y + th + 0.02, tz + k * 1.3 + 0.45, 0x222226);
      // folding steel chair behind the table (facing the ring)
      chair(metal, tx - 0.95, tz + k * 1.3, Math.PI / 2 + (rng() - 0.5) * 0.3, ROOF_Y);
    }
    // one chair left in the ring-side area, knocked over (fighters "used" it)
    chair(metal, -7.2, 4.6, 0.9, ROOF_Y, true);
  }

  // ---------------------------------------------------------------- fire-barrel braziers
  const barrelAt = [[-14.2, -13.6], [14.0, -14.2], [14.6, 10.8], [-14.8, 9.6], [-5.2, -15.2], [6.4, -15.6], [-8.8, 15.8], [9.4, 15.6]];
  barrelAt.forEach(([x, z], i) => {
    const r = 0.32, h = 0.92;
    const col = [0x4a2414, 0x3a2a22, 0x532a1a][i % 3];
    props.add(new THREE.CylinderGeometry(r, r, h, 14, 1, true).translate(x, ROOF_Y + h / 2, z), col);
    for (const y of [0.15, 0.48, 0.8]) metal.add(new THREE.TorusGeometry(r + 0.01, 0.018, 4, 16).rotateX(Math.PI / 2).translate(x, ROOF_Y + y, z), 0x2a1c16);
    glow.add(new THREE.CircleGeometry(r * 0.95, 14).rotateX(-Math.PI / 2).translate(x, ROOF_Y + h - 0.12, z), 0xff5a10, 5);
    glow.add(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.22, 14, 1, true).translate(x, ROOF_Y + h - 0.12, z), 0xff3a08, 1.6);
    flames.push({ pos: [x, ROOF_Y + h - 0.1, z], w: 0.9, h: 1.55, seed: i * 1.37 });
    flames.push({ pos: [x + 0.08, ROOF_Y + h - 0.1, z - 0.05], w: 0.55, h: 1.1, seed: i * 2.91 + 5.0 });
    glows.push({ pos: [x, ROOF_Y + h + 0.35, z], color: 0xff6a1a, intensity: 2.2, size: 1.6 });
    pools.push({ pos: [x, ROOF_Y + h + 0.5, z], color: 0xff7a26, intensity: 9, radius: 9 });
  });

  // ---------------------------------------------------------------- HVAC units, ducts and vents (edges of the deck)
  const hvac = (x, z, w, d, h) => {
    props.box(w, h, d, x, ROOF_Y + h / 2 + 0.15, z, 0x4a4c50);
    metal.box(w + 0.1, 0.15, d + 0.1, x, ROOF_Y + 0.075, z, 0x2a2a2e);
    // louvres
    for (let k = 0; k < 6; k++) props.box(0.04, h * 0.55, d * 0.86, x - Math.sign(x) * (w / 2 + 0.02), ROOF_Y + 0.15 + h * 0.45, z - d * 0.43 + (k + 0.5) * d * 0.86 / 6, 0x2c2e32);
    // fan grilles on top
    for (const fz of [-d / 4, d / 4]) {
      props.add(new THREE.CylinderGeometry(0.78, 0.78, 0.12, 20).translate(x, ROOF_Y + h + 0.21, z + fz), 0x1a1b1e);
      metal.add(new THREE.TorusGeometry(0.8, 0.04, 4, 20).rotateX(Math.PI / 2).translate(x, ROOF_Y + h + 0.28, z + fz), 0x6a6c72);
      for (let b = 0; b < 3; b++) props.box(1.3, 0.02, 0.16, x, ROOF_Y + h + 0.29, z + fz, 0x2a2b2e, 1, b * Math.PI / 3 + 0.2);
    }
    // status LED
    glow.box(0.06, 0.06, 0.02, x - Math.sign(x) * (w / 2 + 0.03), ROOF_Y + h - 0.1, z + d / 2 - 0.3, 0x39ff14, 3);
  };
  hvac(-18.6, -13.5, 3.0, 5.2, 2.1);
  hvac(18.6, -13.5, 3.0, 5.2, 2.1);
  hvac(18.6, 12.8, 3.0, 4.4, 2.0);
  hvac(-18.8, 1.5, 2.6, 3.6, 1.7);
  // ducts from the units into the parapet
  for (const [x, z] of [[-18.6, -16.8], [18.6, -16.8]]) {
    metal.add(new THREE.BoxGeometry(1.0, 0.8, 4.4).translate(x, ROOF_Y + 1.4, z - 2.0), 0x5c5e64);
    metal.add(new THREE.BoxGeometry(1.0, 2.0, 0.8).translate(x, ROOF_Y + 1.0, z - 4.2), 0x5c5e64);
  }
  // mushroom vents + steam
  const ventAt = [[-15.8, -18.8, 1], [12.4, -19.2, 1], [16.2, 3.6, 1], [-6.6, 19.6, 0], [6.0, 19.2, 1], [-19.4, 7.4, 1], [-11.8, -19.6, 0]];
  ventAt.forEach(([x, z, steam], i) => {
    const h = 0.9 + (i % 3) * 0.35;
    metal.add(new THREE.CylinderGeometry(0.22, 0.26, h, 12).translate(x, ROOF_Y + h / 2, z), 0x6e7076);
    metal.add(new THREE.CylinderGeometry(0.05, 0.48, 0.26, 14).translate(x, ROOF_Y + h + 0.13, z), 0x5a5c62);
    if (steam) vents.push({ pos: [x, ROOF_Y + h + 0.25, z], size: 0.75 + (i % 2) * 0.3, rate: 0.16 + (i % 3) * 0.03 });
  });

  // ---------------------------------------------------------------- cable runs: truss towers -> production rack (+X)
  const rackX = 15.6, rackZ = -3.2;
  props.box(1.2, 1.9, 2.6, rackX, ROOF_Y + 0.95, rackZ, 0x17171a);
  for (let k = 0; k < 8; k++) glow.box(0.02, 0.03, 0.05, rackX - 0.61, ROOF_Y + 0.5 + k * 0.17, rackZ - 0.9 + (k % 4) * 0.5, k % 3 ? 0x39ff14 : 0xffb000, 3);
  const cableTo = (x0, z0, x1, z1, wob, r) => {
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6;
      pts.push(new THREE.Vector3(x0 + (x1 - x0) * f + Math.sin(f * 9 + wob) * 0.35, ROOF_Y + r, z0 + (z1 - z0) * f + Math.cos(f * 7 + wob) * 0.35));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    props.add(new THREE.TubeGeometry(curve, 36, r, 5, false), 0x0c0c0e);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * RIG.leg, lz = sz * RIG.leg;
    cableTo(lx + 0.5, lz, rackX - 0.6, rackZ + sz * 0.6, sx * 2 + sz, 0.045);
    cableTo(lx + 0.6, lz + 0.15, rackX - 0.6, rackZ + sz * 0.8 + 0.2, sx * 3 + sz * 2, 0.035);
  }
  cableTo(-8.4, 0.4, rackX - 0.6, rackZ - 0.2, 1.7, 0.04);
  // cable ramp across the gap in the barricade
  props.box(0.6, 0.08, 2.2, B, ROOF_Y + 0.04, rackZ, 0xb08a1a);

  // ---------------------------------------------------------------- LED totems near the -Z corners (seen as the drone crests)
  for (const sx of [-1, 1]) {
    const x = sx * 13.6, z = -18.6, w = 3.0, h = 4.8, y = ROOF_Y + 1.0 + h / 2;
    metal.box(w + 0.3, h + 0.3, 0.25, x, y, z + 0.14, 0x18181c);
    for (const lx of [-w / 2 + 0.3, w / 2 - 0.3]) metal.add(rodBetween([x + lx, ROOF_Y, z + 0.2], [x + lx, y, z + 0.2], 0.07, 8, true), 0x4a4a52);
    addScreen(screen, w, h, [x, y, z - 0.02], Math.PI, sx < 0 ? SCREEN_RECT.ad1 : SCREEN_RECT.ad2, 2);
    pools.push({ pos: [x, ROOF_Y + 2.6, z - 0.8], color: sx < 0 ? 0x05d9e8 : 0xff2a6d, intensity: 10, radius: 9 });
  }

  // ---------------------------------------------------------------- NYC water tank (+X+Z corner region)
  {
    const x = 16.8, z = 18.0, r = 1.9, h = 3.4, legH = 2.8;
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) metal.add(rodBetween([x + lx * r * 0.7, ROOF_Y, z + lz * r * 0.7], [x + lx * r * 0.6, ROOF_Y + legH, z + lz * r * 0.6], 0.09, 6, true), 0x2a2420);
    metal.add(rodBetween([x - r * 0.7, ROOF_Y + 1.2, z - r * 0.7], [x + r * 0.7, ROOF_Y + 1.2, z + r * 0.7], 0.04, 4), 0x2a2420);
    metal.add(rodBetween([x + r * 0.7, ROOF_Y + 1.2, z - r * 0.7], [x - r * 0.7, ROOF_Y + 1.2, z + r * 0.7], 0.04, 4), 0x2a2420);
    props.add(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.2, 16).translate(x, ROOF_Y + legH, z), 0x2a2420);
    props.add(new THREE.CylinderGeometry(r, r * 1.02, h, 20, 1, true).translate(x, ROOF_Y + legH + h / 2, z), 0x5a3a24);
    props.add(new THREE.ConeGeometry(r * 1.12, 1.2, 20).translate(x, ROOF_Y + legH + h + 0.6, z), 0x2e241e);
    for (const y of [0.4, 1.3, 2.2, 3.0]) metal.add(new THREE.TorusGeometry(r * 1.02, 0.035, 4, 24).rotateX(Math.PI / 2).translate(x, ROOF_Y + legH + y, z), 0x1e1a18);
    glows.push({ pos: [x, ROOF_Y + legH + h + 1.25, z], color: 0xff1a08, intensity: 8, size: 0.35, blink: [0.5, 0.0, 0.45] });
  }

  // ---------------------------------------------------------------- road cases, timekeeper table, camera riser
  // (dense production clutter between the barricades and the truss towers; cheap boxes, one family)
  const roadCase = (x, z, w, h, d, rot, col = 0x16161a) => {
    props.box(w, h, d, x, ROOF_Y + h / 2 + 0.06, z, col, 1, rot);
    // aluminium edge extrusions + casters
    for (const yy of [0.08, h + 0.04]) metal.box(w + 0.03, 0.04, d + 0.03, x, ROOF_Y + yy, z, 0xa0a4ac, 1, rot);
    for (const [cx, cz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const ox = cx * (w / 2 - 0.08), oz = cz * (d / 2 - 0.08);
      const c = Math.cos(rot), s2 = Math.sin(rot);
      metal.add(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8).rotateZ(Math.PI / 2).translate(x + ox * c + oz * s2, ROOF_Y + 0.04, z - ox * s2 + oz * c), 0x222226);
    }
  };
  roadCase(13.4, -6.4, 1.2, 0.8, 0.7, 0.1);
  roadCase(13.5, -6.3, 1.0, 0.6, 0.6, -0.15 + 0.0, 0x1c1c22);
  roadCase(-11.0, 10.6, 1.4, 0.9, 0.8, 0.05, 0x22161a);
  roadCase(-11.3, 9.1, 1.0, 0.7, 0.7, -0.2);
  roadCase(10.8, 11.0, 1.2, 1.0, 0.8, 0.3, 0x1a1c24);
  roadCase(-10.9, -10.9, 1.1, 0.75, 0.7, 0.7);
  // timekeeper's bell table at the -Z side (the bell: brass dome)
  props.box(1.2, 0.05, 0.6, 3.2, ROOF_Y + 0.76, -8.2, 0x1a1a1e);
  props.box(1.1, 0.7, 0.5, 3.2, ROOF_Y + 0.38, -8.2, 0x0e0d10);
  metal.add(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(3.0, ROOF_Y + 0.79, -8.2), 0xd4a24c);
  metal.add(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 12).translate(3.0, ROOF_Y + 0.79, -8.2), 0x2a2a2e);
  chair(metal, 3.4, -8.9, 0.1, ROOF_Y);
  // hard-camera riser on the -Z side (behind the barricade line) with a broadcast camera
  props.box(2.4, 0.9, 2.0, -3.6, ROOF_Y + 0.45, -14.6, 0x131316);
  metal.box(2.5, 0.05, 2.1, -3.6, ROOF_Y + 0.92, -14.6, 0x6a6e76);
  metal.add(rodBetween([-3.6, ROOF_Y + 0.95, -14.6], [-3.6, ROOF_Y + 2.1, -14.6], 0.06, 8, true), 0x2a2a30);
  props.box(0.36, 0.4, 0.9, -3.6, ROOF_Y + 2.35, -14.5, 0x1a1a1e);
  metal.add(new THREE.CylinderGeometry(0.13, 0.11, 0.45, 12).rotateX(Math.PI / 2).translate(-3.6, ROOF_Y + 2.38, -13.85), 0x101012);
  glows.push({ pos: [-3.45, ROOF_Y + 2.62, -14.0], color: 0xff1a08, intensity: 6, size: 0.12 });

  // ---------------------------------------------------------------- deck work lights near the parapet (warm sodium)
  for (const [x, z] of [[-21.6, -6], [21.6, -6], [-21.6, 9], [21.6, 6]]) {
    metal.add(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(x, ROOF_Y + 1.2, z), 0x3a3a40);
    props.box(0.4, 0.25, 0.3, x - Math.sign(x) * 0.15, ROOF_Y + 2.45, z, 0x1a1a1c);
    glows.push({ pos: [x - Math.sign(x) * 0.33, ROOF_Y + 2.4, z], color: 0xffa040, intensity: 6, size: 0.5 });
    pools.push({ pos: [x - Math.sign(x) * 0.4, ROOF_Y + 2.35, z], color: 0xffa040, intensity: 14, radius: 10 });
  }

  return { deck, deckMat };
}

// Folding steel chair (seat, back, crossed legs). Added to the metal batch.
function chair(B, x, z, rot, y0, fallen = false) {
  const parts = [];
  const seat = new THREE.BoxGeometry(0.44, 0.04, 0.42).translate(0, 0.46, 0);
  const back = new THREE.BoxGeometry(0.44, 0.34, 0.04).translate(0, 0.78, -0.22);
  parts.push(seat, back);
  for (const sx of [-1, 1]) {
    parts.push(rodBetween([sx * 0.2, 0, 0.2], [sx * 0.2, 0.95, -0.24], 0.015, 4));
    parts.push(rodBetween([sx * 0.2, 0, -0.22], [sx * 0.2, 0.46, 0.18], 0.015, 4));
  }
  const m = new THREE.Matrix4();
  if (fallen) m.makeRotationZ(Math.PI / 2 - 0.1).setPosition(0, 0.23, 0);
  const r = new THREE.Matrix4().makeRotationY(rot);
  const tr = new THREE.Matrix4().makeTranslation(x, y0, z);
  const full = tr.multiply(r).multiply(m);
  for (const g of parts) B.add(g.applyMatrix4(full), 0x8c9098);
}
