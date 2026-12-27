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

  // Dark weathered railway ballast bed base
  c.fillStyle = '#2d2f33';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#262626';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#dcdcdc';
  r.fillRect(0, 0, size, size);

  // Dense, realistic crushed granite/basalt angular stone chips
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.8 + rand() * 2.1;
    const tone = 42 + Math.floor(rand() * 52);
    const rust = rand() > 0.78 ? Math.floor(rand() * 14) : 0;
    c.fillStyle = `rgb(${tone + rust}, ${tone + Math.floor(rust * 0.35)}, ${tone - Math.floor(rust * 0.25)})`;
    c.beginPath();
    c.ellipse(x, y, rad, rad * (0.55 + rand() * 0.55), rand() * Math.PI, 0, Math.PI * 2);
    c.fill();

    const bv = 50 + Math.floor(rand() * 195);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.beginPath();
    b.ellipse(x, y, rad, rad * 0.7, rand() * Math.PI, 0, Math.PI * 2);
    b.fill();

    const rv = 175 + Math.floor(rand() * 72);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(x - rad * 0.5, y - rad * 0.5, rad, rad);
  }

  // Subtle dark iron/oil dust center streak
  const streak = c.createLinearGradient(0, 0, size, 0);
  streak.addColorStop(0, 'rgba(18,16,14,0)');
  streak.addColorStop(0.5, 'rgba(26,20,16,0.28)');
  streak.addColorStop(1, 'rgba(18,16,14,0)');
  c.fillStyle = streak;
  c.fillRect(0, 0, size, size);

  return {
    map: makeTexture(col, { repeatX: 6, repeatY: 16, srgb: true, anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { repeatX: 6, repeatY: 16, anisotropy: maxAniso }),
    roughnessMap: makeTexture(rough, { repeatX: 6, repeatY: 16, anisotropy: maxAniso }),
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

  c.fillStyle = '#a8adb3';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#848484';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#bcbcbc';
  r.fillRect(0, 0, size, size);

  // Subtle weathered concrete aggregate & sunlight variation
  for (let i = 0; i < 3400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1 + rand() * 3.5;
    const v = 135 + Math.floor(rand() * 62);
    c.fillStyle = `rgba(${v},${v + 2},${v + 4},0.34)`;
    c.fillRect(x, y, sz, sz);
    const bv = 95 + Math.floor(rand() * 68);
    b.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
    b.fillRect(x, y, sz, sz);
  }

  // Expansion joint seams
  c.strokeStyle = 'rgba(72,78,86,0.75)';
  c.lineWidth = 3;
  b.strokeStyle = '#252525';
  b.lineWidth = 4;
  for (let p = 0; p < size; p += 128) {
    c.beginPath(); c.moveTo(p, 0); c.lineTo(p, size); c.stroke();
    c.beginPath(); c.moveTo(0, p); c.lineTo(size, p); c.stroke();
    b.beginPath(); b.moveTo(p, 0); b.lineTo(p, size); b.stroke();
    b.beginPath(); b.moveTo(0, p); b.lineTo(size, p); b.stroke();
  }

  // Subtle damp/polished sheen patches
  for (let i = 0; i < 7; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 20 + rand() * 38;
    const g = r.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, 'rgba(70,70,70,0.55)');
    g.addColorStop(1, 'rgba(188,188,188,0)');
    r.fillStyle = g;
    r.beginPath();
    r.arc(px, py, pr, 0, Math.PI * 2);
    r.fill();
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

  c.fillStyle = '#e6b11c';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#555555';
  b.fillRect(0, 0, size, size);

  for (let x = 16; x < size; x += 32) {
    for (let y = 16; y < size; y += 32) {
      c.fillStyle = '#f8cc3d';
      c.beginPath();
      c.arc(x, y, 8, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(120,86,12,0.45)';
      c.lineWidth = 2;
      c.stroke();

      b.fillStyle = '#ececec';
      b.beginPath();
      b.arc(x, y, 8, 0, Math.PI * 2);
      b.fill();
    }
  }
  for (let i = 0; i < 180; i++) {
    c.fillStyle = `rgba(60,52,36,${rand() * 0.2})`;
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

  c.fillStyle = '#5a432f';
  c.fillRect(0, 0, 256, 64);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, 256, 64);

  for (let y = 0; y < 64; y++) {
    const shade = Math.floor((Math.sin(y * 0.45) * 0.5 + 0.5) * 22 + rand() * 14);
    c.fillStyle = `rgba(${72 + shade},${52 + Math.floor(shade * 0.7)},${34 + Math.floor(shade * 0.5)},0.7)`;
    c.fillRect(0, y, 256, 1);
    const bv = 80 + shade * 3;
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y, 256, 1);
  }
  c.strokeStyle = 'rgba(32,22,14,0.6)';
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

// Detailed daytime train body maps (weathered paint, rivets, doors, trim — windows are real reflective glass meshes)
function buildTrainSideMaps(baseColor, stripeColor, rustAmount, seed, maxAniso) {
  const w = 512;
  const h = 256;
  const col = createCanvas(w, h);
  const rough = createCanvas(w, h);
  const bump = createCanvas(w, h);
  const c = col.getContext('2d');
  const r = rough.getContext('2d');
  const b = bump.getContext('2d');
  const rand = mulberry32(seed);

  c.fillStyle = baseColor;
  c.fillRect(0, 0, w, h);
  r.fillStyle = '#5c5c5c';
  r.fillRect(0, 0, w, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);

  // Corrugated steel horizontal ribs
  for (let y = 0; y < h; y += 8) {
    c.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
    c.fillRect(0, y, w, 3);
    b.fillStyle = y % 16 === 0 ? '#a8a8a8' : '#585858';
    b.fillRect(0, y, w, 3);
  }

  // Lower skirt grime
  const grime = c.createLinearGradient(0, h * 0.62, 0, h);
  grime.addColorStop(0, 'rgba(30,28,25,0)');
  grime.addColorStop(1, 'rgba(30,28,25,0.55)');
  c.fillStyle = grime;
  c.fillRect(0, h * 0.62, w, h * 0.38);

  // Painted transit stripe + crisp silver trim line
  c.fillStyle = stripeColor;
  c.fillRect(0, 152, w, 24);
  c.fillStyle = 'rgba(255,255,255,0.55)';
  c.fillRect(0, 149, w, 3);
  c.fillRect(0, 176, w, 3);
  r.fillStyle = '#383838';
  r.fillRect(0, 149, w, 30);

  // Subtle rust / weathered paint streaks
  for (let i = 0; i < rustAmount; i++) {
    const rx = rand() * w;
    const ry = 18 + rand() * 195;
    const rw = 3 + rand() * 16;
    const rh = 12 + rand() * 68;
    const g = c.createLinearGradient(rx, ry, rx, ry + rh);
    g.addColorStop(0, `rgba(128, 58, 28, ${0.22 + rand() * 0.3})`);
    g.addColorStop(1, 'rgba(102, 46, 22, 0)');
    c.fillStyle = g;
    c.fillRect(rx, ry, rw, rh);
    r.fillStyle = 'rgba(215,215,215,0.68)';
    r.fillRect(rx, ry, rw, rh * 0.8);
  }

  // Vertical panel seams, sliding doors & rivets
  c.strokeStyle = 'rgba(20,24,32,0.55)';
  c.lineWidth = 3;
  b.strokeStyle = '#303030';
  b.lineWidth = 3;
  for (let x = 0; x < w; x += 128) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
    b.beginPath(); b.moveTo(x, 0); b.lineTo(x, h); b.stroke();
    // Double rivet column along seam
    for (let y = 12; y < h; y += 16) {
      b.fillStyle = '#d8d8d8';
      b.fillRect(x + 6, y, 2, 2);
      b.fillRect(x + 120, y, 2, 2);
    }
  }

  // Freight markings on cargo styles
  if (rustAmount >= 45) {
    c.fillStyle = 'rgba(248,245,235,0.82)';
    c.font = 'bold 28px monospace';
    c.fillText('NL-409', 26, 114);
    c.fillText('EXPRESS', 286, 114);
    c.strokeStyle = 'rgba(248,245,235,0.4)';
    c.lineWidth = 2;
    c.strokeRect(20, 82, 130, 44);
  }

  return {
    map: makeTexture(col, { srgb: true, anisotropy: maxAniso }),
    roughnessMap: makeTexture(rough, { anisotropy: maxAniso }),
    bumpMap: makeTexture(bump, { anisotropy: maxAniso }),
  };
}

function buildHazardStripeMap(maxAniso) {
  const c = createCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1f2937';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 6, 64);
    ctx.lineTo(x - 18, 64);
    ctx.closePath();
    ctx.fill();
  }
  const rand = mulberry32(7731);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 36; i++) {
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
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 112, 512, 16);

  ctx.fillStyle = '#0f172a';
  for (let i = 0; i < 512; i += 32) {
    ctx.fillRect(i, 0, 14, 16);
    ctx.fillRect(i, 112, 14, 16);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LOW CLEARANCE', 256, 54);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('▼  ROLL UNDER  ▼', 256, 92);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildStationSignMap(text, subtext, accent, maxAniso) {
  const c = createCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 110, 512, 18);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 54);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(subtext, 256, 92);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

function buildRealisticCityFacade(style, seed, maxAniso) {
  const w = 512;
  const h = 512;
  const c = createCanvas(w, h);
  const r = createCanvas(w, h);
  const b = createCanvas(w, h);
  const m = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const ro = r.getContext('2d');
  const bu = b.getContext('2d');
  const me = m.getContext('2d');
  const rand = mulberry32(seed);

  if (style === 'concrete') {
    ctx.fillStyle = '#4c5158';
    ctx.fillRect(0, 0, w, h);
    ro.fillStyle = '#cfcfcf';
    ro.fillRect(0, 0, w, h);
    bu.fillStyle = '#909090';
    bu.fillRect(0, 0, w, h);
    me.fillStyle = '#141414';
    me.fillRect(0, 0, w, h);

    // Precast concrete panel grid & grime speckles
    for (let i = 0; i < 4200; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const v = 56 + Math.floor(rand() * 42);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.35)`;
      ctx.fillRect(px, py, 2 + rand() * 3, 2 + rand() * 3);
    }

    // Horizontal spandrel ledges + recessed sky-reflecting office windows
    for (let y = 14; y < h; y += 44) {
      // Dark underside shadow ledge
      ctx.fillStyle = '#33383f';
      ctx.fillRect(0, y - 5, w, 5);
      bu.fillStyle = '#d4d4d4';
      bu.fillRect(0, y - 6, w, 6);

      for (let x = 14; x < w - 10; x += 48) {
        const ww = 34;
        const wh = 26;
        // Dark steel mullion frame
        ctx.fillStyle = '#1d2229';
        ctx.fillRect(x - 2, y - 2, ww + 4, wh + 4);
        bu.fillStyle = '#363636';
        bu.fillRect(x, y, ww, wh);

        // Varied interior depth + subtle sky reflection gradient
        const dark = 18 + Math.floor(rand() * 24);
        const wg = ctx.createLinearGradient(x, y, x, y + wh);
        wg.addColorStop(0, `rgb(${dark + 22},${dark + 38},${dark + 54})`);
        wg.addColorStop(1, `rgb(${dark},${dark + 8},${dark + 16})`);
        ctx.fillStyle = wg;
        ctx.fillRect(x, y, ww, wh);

        // Optional interior blind slat
        if (rand() > 0.52) {
          ctx.fillStyle = 'rgba(130, 140, 152, 0.22)';
          ctx.fillRect(x, y, ww, wh * (0.25 + rand() * 0.35));
        }

        // Low roughness & high metalness for glossy glass panes
        ro.fillStyle = '#242424';
        ro.fillRect(x, y, ww, wh);
        me.fillStyle = '#c8c8c8';
        me.fillRect(x, y, ww, wh);
      }
    }

    // Subtle vertical rain-streak weathering
    for (let i = 0; i < 36; i++) {
      const sx = rand() * w;
      const sg = ctx.createLinearGradient(sx, 0, sx, h);
      sg.addColorStop(0, 'rgba(20,22,26,0.22)');
      sg.addColorStop(0.5, 'rgba(20,22,26,0.06)');
      sg.addColorStop(1, 'rgba(20,22,26,0.25)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx, 0, 4 + rand() * 14, h);
    }
  } else if (style === 'brick') {
    ctx.fillStyle = '#47302a';
    ctx.fillRect(0, 0, w, h);
    ro.fillStyle = '#dedede';
    ro.fillRect(0, 0, w, h);
    bu.fillStyle = '#9a9a9a';
    bu.fillRect(0, 0, w, h);
    me.fillStyle = '#080808';
    me.fillRect(0, 0, w, h);

    // Individual weathered dark brick courses
    for (let y = 0; y < h; y += 8) {
      const offset = (y / 8) % 2 === 0 ? 0 : 8;
      ctx.fillStyle = 'rgba(24,20,18,0.45)';
      ctx.fillRect(0, y, w, 1);
      bu.fillStyle = '#404040';
      bu.fillRect(0, y, w, 1);
      for (let x = -offset; x < w; x += 16) {
        const shade = Math.floor(rand() * 24) - 10;
        ctx.fillStyle = `rgb(${78 + shade},${48 + Math.floor(shade * 0.6)},${40 + Math.floor(shade * 0.5)})`;
        ctx.fillRect(x + 1, y + 1, 14, 6);
      }
    }

    // Industrial steel-frame recessed loft windows with stone sills
    for (let y = 26; y < h; y += 64) {
      for (let x = 22; x < w - 16; x += 64) {
        const ww = 38;
        const wh = 40;
        // Stone lintel & sill
        ctx.fillStyle = '#6c6a66';
        ctx.fillRect(x - 3, y - 5, ww + 6, 5);
        ctx.fillRect(x - 3, y + wh, ww + 6, 5);
        bu.fillStyle = '#ececec';
        bu.fillRect(x - 3, y - 5, ww + 6, 5);
        bu.fillRect(x - 3, y + wh, ww + 6, 5);

        ctx.fillStyle = '#182028';
        ctx.fillRect(x, y, ww, wh);
        // Subtle 2x2 steel muntin bars
        ctx.fillStyle = '#2d333b';
        ctx.fillRect(x + ww / 2 - 1, y, 2, wh);
        ctx.fillRect(x, y + wh / 2 - 1, ww, 2);

        ro.fillStyle = '#2a2a2a';
        ro.fillRect(x, y, ww, wh);
        bu.fillStyle = '#282828';
        bu.fillRect(x, y, ww, wh);
        me.fillStyle = '#b4b4b4';
        me.fillRect(x, y, ww, wh);
      }
    }
  } else {
    // Sleek dark steel-and-glass curtain wall skyscraper
    ctx.fillStyle = '#222b36';
    ctx.fillRect(0, 0, w, h);
    ro.fillStyle = '#2a2a2a';
    ro.fillRect(0, 0, w, h);
    bu.fillStyle = '#606060';
    bu.fillRect(0, 0, w, h);
    me.fillStyle = '#d4d4d4';
    me.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        const tint = 28 + Math.floor(rand() * 34);
        const g = ctx.createLinearGradient(x, y, x + 32, y + 32);
        g.addColorStop(0, `rgb(${tint + 12},${tint + 32},${tint + 52})`);
        g.addColorStop(1, `rgb(${tint - 4},${tint + 10},${tint + 24})`);
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, y + 2, 28, 28);

        if (rand() > 0.6) {
          ctx.fillStyle = 'rgba(180,205,230,0.14)';
          ctx.fillRect(x + 2, y + 2, 28, 10 + rand() * 8);
        }
        // Dark anodized mullions
        ctx.fillStyle = '#141920';
        ctx.fillRect(x, y, 2, 32);
        ctx.fillRect(x, y, 32, 2);
        bu.fillStyle = '#d0d0d0';
        bu.fillRect(x, y, 2, 32);
        bu.fillRect(x, y, 32, 2);
        ro.fillStyle = '#888888';
        ro.fillRect(x, y, 2, 32);
        ro.fillRect(x, y, 32, 2);
      }
    }
  }

  return {
    map: makeTexture(c, { repeatX: 1, repeatY: 1.5, srgb: true, anisotropy: maxAniso }),
    roughnessMap: makeTexture(ro, { repeatX: 1, repeatY: 1.5, anisotropy: maxAniso }),
    bumpMap: makeTexture(bu, { repeatX: 1, repeatY: 1.5, anisotropy: maxAniso }),
    metalnessMap: makeTexture(m, { repeatX: 1, repeatY: 1.5, anisotropy: maxAniso }),
  };
}

function buildCoinMap(maxAniso) {
  const s = 128;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s * 0.36, s * 0.34, 8, s / 2, s / 2, s * 0.55);
  g.addColorStop(0, '#fff9c4');
  g.addColorStop(0.45, '#f5b824');
  g.addColorStop(1, '#a16207');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  ctx.strokeStyle = 'rgba(110,65,4,0.6)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,250,205,0.9)';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', s / 2, s / 2 + 2);

  return makeTexture(c, { srgb: true, anisotropy: maxAniso });
}

// Bright sunny daytime equirectangular sky dome with soft volumetric clouds & glowing sun disc
function buildDaytimeSkyTexture() {
  const w = 1024;
  const h = 512;
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const rand = mulberry32(2026);

  // Rich crisp sunny sky zenith-to-horizon daylight gradient
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#0c4a9c');
  g.addColorStop(0.24, '#1e73cc');
  g.addColorStop(0.45, '#54a4ea');
  g.addColorStop(0.55, '#b6daf8'); // crisp sunlit horizon band
  g.addColorStop(0.66, '#d4d8d2'); // ground bounce for PMREM
  g.addColorStop(1.0, '#78746d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Crisp fluffy sunlit clouds positioned in the camera's forward horizon band
  for (let i = 0; i < 38; i++) {
    const cx = rand() * w;
    const cy = h * (0.28 + rand() * 0.22);
    const cw = 65 + rand() * 125;
    const puffs = 5 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rand() - 0.5) * cw;
      const py = cy + (rand() - 0.5) * 18;
      const pr = 20 + rand() * 34;
      const cg = ctx.createRadialGradient(px, py - pr * 0.22, 3, px, py, pr);
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      cg.addColorStop(0.55, 'rgba(240, 247, 255, 0.58)');
      cg.addColorStop(1, 'rgba(240, 247, 255, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bright sun disc & atmospheric halo positioned ahead-right
  const sx = w * 0.62;
  const sy = h * 0.28;
  const halo = ctx.createRadialGradient(sx, sy, 6, sx, sy, 120);
  halo.addColorStop(0, 'rgba(255, 255, 240, 1)');
  halo.addColorStop(0.14, 'rgba(255, 248, 210, 0.92)');
  halo.addColorStop(0.4, 'rgba(255, 232, 175, 0.35)');
  halo.addColorStop(1, 'rgba(255, 232, 175, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sx, sy, 120, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

function buildGlowSpriteTexture(innerColor) {
  const s = 128;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.28, innerColor.replace('1)', '0.52)'));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildLensFlareTexture() {
  const s = 256;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  // Core radial glow
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s * 0.45);
  g.addColorStop(0, 'rgba(255,255,245,1)');
  g.addColorStop(0.16, 'rgba(255,245,205,0.85)');
  g.addColorStop(0.42, 'rgba(255,220,145,0.28)');
  g.addColorStop(1, 'rgba(255,220,145,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  // Subtle horizontal anamorphic headlight streak
  const streak = ctx.createLinearGradient(0, s / 2, s, s / 2);
  streak.addColorStop(0, 'rgba(255,245,215,0)');
  streak.addColorStop(0.5, 'rgba(255,250,225,0.75)');
  streak.addColorStop(1, 'rgba(255,245,215,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, s / 2 - 4, s, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDustPuffTexture() {
  const s = 128;
  const c = createCanvas(s, s);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s * 0.48);
  g.addColorStop(0, 'rgba(235, 226, 210, 0.85)');
  g.addColorStop(0.55, 'rgba(210, 200, 182, 0.42)');
  g.addColorStop(1, 'rgba(210, 200, 182, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.48, 0, Math.PI * 2);
  ctx.fill();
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
    commuterSide: buildTrainSideMaps('#d8dfe6', '#0284c7', 14, 501, maxAniso),
    freightRust: buildTrainSideMaps('#8e4434', '#f59e0b', 56, 602, maxAniso),
    freightTeal: buildTrainSideMaps('#2f646d', '#fbbf24', 44, 703, maxAniso),
    hazard: buildHazardStripeMap(maxAniso),
    gantrySign: buildGantrySignMap(maxAniso),
    stationSignA: buildStationSignMap('PLATFORM 04', 'EXPRESS RAIL YARD', '#f59e0b', maxAniso),
    stationSignB: buildStationSignMap('CENTRAL LINE', 'OVERPASS • NORTH EXIT', '#0284c7', maxAniso),
    cityA: buildRealisticCityFacade('concrete', 811, maxAniso),
    cityB: buildRealisticCityFacade('brick', 919, maxAniso),
    cityC: buildRealisticCityFacade('glass', 1024, maxAniso),
    coin: buildCoinMap(maxAniso),
    skyDome: buildDaytimeSkyTexture(),
    warmGlow: buildGlowSpriteTexture('rgba(255, 210, 128, 1)'),
    headlightFlare: buildLensFlareTexture(),
    redGlow: buildGlowSpriteTexture('rgba(255, 65, 65, 1)'),
    dustPuff: buildDustPuffTexture(),
  };
}
