import * as THREE from 'three';

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function makeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = false, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper for crisp procedural grain
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildGravelMaps(maxAniso) {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const r = rough.getContext('2d');
  const rand = mulberry32(1042);

  c.fillStyle = '#1f2329';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#404040';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#c8c8c8';
  r.fillRect(0, 0, size, size);

  // Crushed stone ballast pebbles
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1.6 + rand() * 4.2;
    const tone = 28 + Math.floor(rand() * 46);
    const warm = Math.floor(rand() * 10);
    c.fillStyle = `rgb(${tone + warm}, ${tone + Math.floor(warm * 0.6)}, ${tone + 4})`;
    c.beginPath();
    c.ellipse(x, y, rad, rad * (0.65 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    c.fill();

    const bv = 60 + Math.floor(rand() * 170);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.beginPath();
    b.ellipse(x, y, rad, rad * 0.78, rand() * Math.PI, 0, Math.PI * 2);
    b.fill();

    // Damp patches reflect more light (lower roughness)
    const rv = 110 + Math.floor(rand() * 115);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(x - rad * 0.5, y - rad * 0.5, rad, rad);
  }

  // Wet longitudinal drainage sheen streaks
  for (let i = 0; i < 8; i++) {
    const x = rand() * size;
    const w = 12 + rand() * 28;
    const grad = r.createLinearGradient(x - w, 0, x + w, 0);
    grad.addColorStop(0, 'rgba(70,70,70,0)');
    grad.addColorStop(0.5, 'rgba(52,52,52,0.72)');
    grad.addColorStop(1, 'rgba(70,70,70,0)');
    r.fillStyle = grad;
    r.fillRect(x - w, 0, w * 2, size);
  }

  return {
    map: makeTexture(col, { repeatX: 2.5, repeatY: 6, srgb: true, anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { repeatX: 2.5, repeatY: 6, anisotropy: maxAniso }),
    roughnessMap: makeTexture(rough, { repeatX: 2.5, repeatY: 6, anisotropy: maxAniso }),
  };
}

function buildConcreteMaps(maxAniso) {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const r = rough.getContext('2d');
  const rand = mulberry32(2088);

  c.fillStyle = '#383d46';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#b4b4b4';
  r.fillRect(0, 0, size, size);

  // Subtle concrete speckle & grime
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1 + rand() * 3;
    const v = 46 + Math.floor(rand() * 36);
    c.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    c.fillRect(x, y, sz, sz);
    const bv = 95 + Math.floor(rand() * 65);
    b.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
    b.fillRect(x, y, sz, sz);
  }

  // Expansion joint seams
  c.strokeStyle = 'rgba(14,17,22,0.85)';
  c.lineWidth = 3;
  b.strokeStyle = '#1d1d1d';
  b.lineWidth = 4;
  for (let p = 0; p < size; p += 128) {
    c.beginPath(); c.moveTo(p, 0); c.lineTo(p, size); c.stroke();
    c.beginPath(); c.moveTo(0, p); c.lineTo(size, p); c.stroke();
    b.beginPath(); b.moveTo(p, 0); b.lineTo(p, size); b.stroke();
    b.beginPath(); b.moveTo(0, p); b.lineTo(size, p); b.stroke();
  }

  // Rain puddles (glossy low-roughness regions)
  for (let i = 0; i < 10; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 22 + rand() * 44;
    const g = r.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, 'rgba(30,30,30,0.85)');
    g.addColorStop(0.65, 'rgba(55,55,55,0.55)');
    g.addColorStop(1, 'rgba(180,180,180,0)');
    r.fillStyle = g;
    r.beginPath();
    r.arc(px, py, pr, 0, Math.PI * 2);
    r.fill();

    // Slightly darker wet concrete albedo inside puddle
    const cg = c.createRadialGradient(px, py, 2, px, py, pr);
    cg.addColorStop(0, 'rgba(20,24,30,0.45)');
    cg.addColorStop(1, 'rgba(20,24,30,0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(px, py, pr, 0, Math.PI * 2);
    c.fill();
  }

  return {
    map: makeTexture(col, { repeatX: 1, repeatY: 6, srgb: true, anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { repeatX: 1, repeatY: 6, anisotropy: maxAniso }),
    roughnessMap: makeTexture(rough, { repeatX: 1, repeatY: 6, anisotropy: maxAniso }),
  };
}

function buildTactileYellowMaps(maxAniso) {
  const size = 128;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rand = mulberry32(3199);

  c.fillStyle = '#c4961a';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#555555';
  b.fillRect(0, 0, size, size);

  // Tactile raised domes
  for (let x = 16; x < size; x += 32) {
    for (let y = 16; y < size; y += 32) {
      c.fillStyle = '#dbb02f';
      c.beginPath();
      c.arc(x, y, 8, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(70,50,10,0.5)';
      c.lineWidth = 2;
      c.stroke();

      b.fillStyle = '#ececec';
      b.beginPath();
      b.arc(x, y, 8, 0, Math.PI * 2);
      b.fill();
    }
  }
  // Scuff grime
  for (let i = 0; i < 240; i++) {
    c.fillStyle = `rgba(30,26,18,${rand() * 0.28})`;
    c.fillRect(rand() * size, rand() * size, 2 + rand() * 8, 1 + rand() * 3);
  }

  return {
    map: makeTexture(col, { repeatX: 1, repeatY: 28, srgb: true, anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { repeatX: 1, repeatY: 28, anisotropy: maxAniso }),
  };
}

function buildWoodMaps(maxAniso) {
  const col = createCanvas(256, 64);
  const bump = createCanvas(256, 64);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rand = mulberry32(4411);

  c.fillStyle = '#2d2219';
  c.fillRect(0, 0, 256, 64);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, 256, 64);

  for (let y = 0; y < 64; y++) {
    const shade = Math.floor((Math.sin(y * 0.45) * 0.5 + 0.5) * 18 + rand() * 14);
    c.fillStyle = `rgba(${34 + shade},${24 + Math.floor(shade * 0.7)},${16 + Math.floor(shade * 0.5)},0.65)`;
    c.fillRect(0, y, 256, 1);
    const bv = 80 + shade * 3;
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y, 256, 1);
  }
  // Cracks & weathering
  c.strokeStyle = 'rgba(12,9,6,0.75)';
  for (let i = 0; i < 18; i++) {
    const x = rand() * 256;
    const y = rand() * 64;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 16 + rand() * 40, y + (rand() - 0.5) * 4);
    c.stroke();
  }

  return {
    map: makeTexture(col, { srgb: true, anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { anisotropy: maxAniso }),
  };
}

function buildTrainSideMaps(baseColor, stripeColor, rustAmount, seed, maxAniso) {
  const w = 512;
  const h = 256;
  const col = createCanvas(w, h);
  const rough = createCanvas(w, h);
  const em = createCanvas(w, h);
  const c = col.getContext('2d');
  const r = rough.getContext('2d');
  const e = em.getContext('2d');
  const rand = mulberry32(seed);

  // Base metallic body
  c.fillStyle = baseColor;
  c.fillRect(0, 0, w, h);
  r.fillStyle = '#686868';
  r.fillRect(0, 0, w, h);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, w, h);

  // Horizontal brushed/corrugated panel ribs
  for (let y = 0; y < h; y += 8) {
    c.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    c.fillRect(0, y, w, 3);
  }

  // Lower skirt grime
  const grime = c.createLinearGradient(0, h * 0.55, 0, h);
  grime.addColorStop(0, 'rgba(18,16,14,0)');
  grime.addColorStop(1, 'rgba(18,16,14,0.72)');
  c.fillStyle = grime;
  c.fillRect(0, h * 0.55, w, h * 0.45);

  // Accent stripe
  c.fillStyle = stripeColor;
  c.fillRect(0, 154, w, 20);
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.fillRect(0, 154, w, 4);

  // Rust streaks dripping from rivets/windows
  for (let i = 0; i < rustAmount; i++) {
    const rx = rand() * w;
    const ry = 20 + rand() * 190;
    const rw = 3 + rand() * 18;
    const rh = 12 + rand() * 72;
    const g = c.createLinearGradient(rx, ry, rx, ry + rh);
    g.addColorStop(0, `rgba(112, 52, 24, ${0.28 + rand() * 0.35})`);
    g.addColorStop(1, 'rgba(92, 42, 20, 0)');
    c.fillStyle = g;
    c.fillRect(rx, ry, rw, rh);

    r.fillStyle = 'rgba(215,215,215,0.7)';
    r.fillRect(rx, ry, rw, rh * 0.8);
  }

  // Vertical panel seams & doors
  c.strokeStyle = 'rgba(10,12,16,0.65)';
  c.lineWidth = 3;
  for (let x = 0; x < w; x += 128) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
  }

  // Windows for commuter-style train (when rustAmount < 45)
  if (rustAmount < 45) {
    for (let x = 22; x < w; x += 64) {
      const ww = 44;
      const wh = 62;
      const wy = 58;
      // Dark window frame
      c.fillStyle = '#0e131b';
      c.fillRect(x - 3, wy - 3, ww + 6, wh + 6);
      // Warm lit interior glass
      const lit = rand() > 0.22;
      if (lit) {
        const wg = c.createLinearGradient(x, wy, x, wy + wh);
        wg.addColorStop(0, '#ffd89a');
        wg.addColorStop(0.55, '#c9883a');
        wg.addColorStop(1, '#3b2c1d');
        c.fillStyle = wg;
        c.fillRect(x, wy, ww, wh);
        e.fillStyle = 'rgba(255, 198, 120, 0.72)';
        e.fillRect(x + 2, wy + 2, ww - 4, wh - 4);
      } else {
        c.fillStyle = '#182433';
        c.fillRect(x, wy, ww, wh);
      }
      // Glossy glass reflection
      r.fillStyle = '#141414';
      r.fillRect(x, wy, ww, wh);
    }
  } else {
    // Freight markings / hazard stencil
    c.fillStyle = 'rgba(240,235,220,0.65)';
    c.font = 'bold 28px monospace';
    c.fillText('NL-409', 34, 118);
    c.fillText('CARGO', 300, 118);
  }

  // Subtle rain streaks on roughness map
  for (let i = 0; i < 65; i++) {
    const sx = rand() * w;
    r.fillStyle = 'rgba(35,35,35,0.55)';
    r.fillRect(sx, rand() * h * 0.4, 2, 40 + rand() * 140);
  }

  return {
    map: makeTexture(col, { srgb: true, anisotropy: maxAniso }),
    roughnessMap: makeTexture(rough, { anisotropy: maxAniso }),
    emissiveMap: makeTexture(em, { srgb: true, anisotropy: maxAniso }),
  };
}

function buildHazardStripeMap(maxAniso) {
  const c = createCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d99a16';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#17191d';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 6, 64);
    ctx.lineTo(x - 18, 64);
    ctx.closePath();
    ctx.fill();
  }
  // Scratches
  const rand = mulberry32(7731);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i < 40; i++) {
    const x = rand() * 256;
    const y = rand() * 64;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 18, y + (rand() - 0.5) * 10);
    ctx.stroke();
  }
  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildGantrySignMap(maxAniso) {
  const c = createCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#101824';
  ctx.fillRect(0, 0, 512, 128);

  // Amber border bars
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 112, 512, 16);

  // Diagonal end chevrons
  ctx.fillStyle = '#1e293b';
  for (let i = 0; i < 512; i += 32) {
    ctx.fillRect(i, 0, 14, 16);
    ctx.fillRect(i, 112, 14, 16);
  }

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LOW CLEARANCE', 256, 54);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('▼  SLIDE UNDER  ▼', 256, 92);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildStationSignMap(text, subtext, accent, maxAniso) {
  const c = createCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d1420';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 52);

  ctx.fillStyle = accent;
  ctx.font = 'bold 24px monospace';
  ctx.fillText(subtext, 256, 94);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildCityFacadeMap(seed, maxAniso) {
  const c = createCanvas(256, 512);
  const e = createCanvas(256, 512);
  const ctx = c.getContext('2d');
  const em = e.getContext('2d');
  const rand = mulberry32(seed);

  ctx.fillStyle = '#0b101b';
  ctx.fillRect(0, 0, 256, 512);
  em.fillStyle = '#000000';
  em.fillRect(0, 0, 256, 512);

  for (let y = 18; y < 500; y += 22) {
    for (let x = 14; x < 244; x += 26) {
      if (rand() > 0.38) {
        const warm = rand() > 0.45;
        const color = warm ? '#ffcb77' : '#8ecae6';
        const alpha = 0.35 + rand() * 0.55;
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.fillRect(x, y, 16, 11);
        em.fillStyle = color;
        em.globalAlpha = alpha;
        em.fillRect(x, y, 16, 11);
      }
    }
  }
  ctx.globalAlpha = 1;
  em.globalAlpha = 1;

  return {
    map: makeTexture(c, { srgb: true, anisotropy: maxAniso }),
    emissiveMap: makeTexture(e, { srgb: true, anisotropy: maxAniso }),
  };
}

function buildCoinMap(maxAniso) {
  const s = 128;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s * 0.36, s * 0.34, 8, s / 2, s / 2, s * 0.55);
  g.addColorStop(0, '#fff7b8');
  g.addColorStop(0.45, '#f5b824');
  g.addColorStop(1, '#9c6306');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  ctx.strokeStyle = 'rgba(110,65,4,0.65)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,244,175,0.85)';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', s / 2, s / 2 + 2);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildSkyDomeTexture() {
  const c = createCanvas(32, 512);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#070b14');
  g.addColorStop(0.32, '#111c30');
  g.addColorStop(0.56, '#1f2940');
  g.addColorStop(0.72, '#3a2b3d'); // dusty dusk horizon
  g.addColorStop(0.84, '#4c3335'); // warm urban sodium haze
  g.addColorStop(1.0, '#141924');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildGlowSpriteTexture(innerColor) {
  const s = 128;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.32, innerColor.replace('1)', '0.45)'));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures(renderer) {
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);
  return {
    gravel: buildGravelMaps(maxAniso),
    concrete: buildConcreteMaps(maxAniso),
    tactileYellow: buildTactileYellowMaps(maxAniso),
    wood: buildWoodMaps(maxAniso),
    commuterSide: buildTrainSideMaps('#344252', '#38bdf8', 22, 501, maxAniso),
    freightRust: buildTrainSideMaps('#5e2d24', '#d97706', 78, 602, maxAniso),
    freightTeal: buildTrainSideMaps('#244348', '#f59e0b', 64, 703, maxAniso),
    hazard: buildHazardStripeMap(maxAniso),
    gantrySign: buildGantrySignMap(maxAniso),
    stationSignA: buildStationSignMap('PLATFORM 04', 'METRO YARD EXPRESS', '#f59e0b', maxAniso),
    stationSignB: buildStationSignMap('CENTRAL LINE', 'EXIT • NORTH GATE', '#38bdf8', maxAniso),
    cityA: buildCityFacadeMap(811, maxAniso),
    cityB: buildCityFacadeMap(919, maxAniso),
    coin: buildCoinMap(maxAniso),
    skyDome: buildSkyDomeTexture(),
    warmGlow: buildGlowSpriteTexture('rgba(255, 198, 110, 1)'),
    headlightGlow: buildGlowSpriteTexture('rgba(255, 244, 210, 1)'),
    redGlow: buildGlowSpriteTexture('rgba(255, 65, 65, 1)'),
  };
}
