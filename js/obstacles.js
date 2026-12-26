import * as THREE from 'three';
import { CONFIG } from './config.js';

export class ObstacleManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;

    this.trains = [];
    this.barriers = [];
    this.gantries = [];
    this.coins = [];
    this.powerups = [];

    this.nextSpawnZ = -44;
    this.waveCount = 0;

    this._initMaterials();
    this._initPools();
  }

  _initMaterials() {
    this.matCommuter = new THREE.MeshStandardMaterial({
      map: this.textures.commuterSide.map,
      roughnessMap: this.textures.commuterSide.roughnessMap,
      emissiveMap: this.textures.commuterSide.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.9,
      roughness: 0.45,
      metalness: 0.55,
    });

    this.matFreightRust = new THREE.MeshStandardMaterial({
      map: this.textures.freightRust.map,
      roughnessMap: this.textures.freightRust.roughnessMap,
      roughness: 0.65,
      metalness: 0.42,
    });

    this.matFreightTeal = new THREE.MeshStandardMaterial({
      map: this.textures.freightTeal.map,
      roughnessMap: this.textures.freightTeal.roughnessMap,
      roughness: 0.62,
      metalness: 0.48,
    });

    this.matTrainRoof = new THREE.MeshStandardMaterial({
      color: 0x2a313b,
      roughness: 0.68,
      metalness: 0.5,
    });

    this.matBogie = new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 0.72,
      metalness: 0.65,
    });

    this.matWindshield = new THREE.MeshStandardMaterial({
      color: 0x0f1a29,
      roughness: 0.14,
      metalness: 0.85,
    });

    this.matHeadlight = new THREE.MeshBasicMaterial({ color: 0xfff7dc });
    this.matTaillight = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    this.matBeam = new THREE.MeshBasicMaterial({
      color: 0xffe8b0,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.matHeadlightGlow = new THREE.SpriteMaterial({
      map: this.textures.headlightGlow,
      color: 0xfff2cc,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.matRedGlow = new THREE.SpriteMaterial({
      map: this.textures.redGlow,
      color: 0xff3b30,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.matHazard = new THREE.MeshStandardMaterial({
      map: this.textures.hazard,
      roughness: 0.5,
      metalness: 0.15,
    });

    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      roughness: 0.42,
      metalness: 0.8,
    });

    this.matBeacon = new THREE.MeshBasicMaterial({ color: 0xffa726 });

    this.matGantrySign = new THREE.MeshStandardMaterial({
      map: this.textures.gantrySign,
      emissiveMap: this.textures.gantrySign,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.82,
      roughness: 0.35,
    });

    this.matCoin = new THREE.MeshStandardMaterial({
      map: this.textures.coin,
      color: 0xffcf40,
      emissive: 0x6b4500,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.92,
    });

    this.matMagnet = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.6,
    });

    this.matShield = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.6,
    });
  }

  _buildTrainMesh(length, styleIdx) {
    const group = new THREE.Group();
    const width = 2.48;
    const height = 3.25;
    const bodyMat =
      styleIdx === 0
        ? this.matCommuter
        : styleIdx === 1
          ? this.matFreightRust
          : this.matFreightTeal;

    // Main car body
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), [
      bodyMat, // +x
      bodyMat, // -x
      this.matTrainRoof, // +y
      this.matBogie, // -y
      this.matTrainRoof, // +z (front face toward player)
      this.matTrainRoof, // -z (rear face)
    ]);
    body.position.y = height / 2 + 0.62;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Roof bevel & AC pods
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.22, length - 0.25), this.matTrainRoof);
    roofCap.position.y = height + 0.68;
    group.add(roofCap);

    const acGeo = new THREE.BoxGeometry(1.45, 0.34, 2.3);
    for (let z = -length * 0.3; z <= length * 0.31; z += length * 0.3) {
      const ac = new THREE.Mesh(acGeo, this.matSteel);
      ac.position.set(0, height + 0.92, z);
      group.add(ac);
    }

    // Undercarriage bogies & wheels
    const bogieGeo = new THREE.BoxGeometry(2.1, 0.56, 2.6);
    for (const bz of [-length * 0.33, length * 0.33]) {
      const bogie = new THREE.Mesh(bogieGeo, this.matBogie);
      bogie.position.set(0, 0.35, bz);
      group.add(bogie);
    }

    // Front face (+Z facing approaching runner)
    const frontZ = length / 2 + 0.02;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(width - 0.38, 1.05, 0.08), this.matWindshield);
    windshield.position.set(0, 2.8, frontZ);
    group.add(windshield);

    // Front amber destination strip
    const dest = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 0.06), this.matBeacon);
    dest.position.set(0, 3.55, frontZ);
    group.add(dest);

    // Dual front headlights + additive glow sprites + volumetric beam cones
    const headlightGroup = new THREE.Group();
    const beamGeo = new THREE.ConeGeometry(1.9, 13.5, 14, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    for (const hx of [-0.82, 0.82]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), this.matHeadlight);
      lamp.position.set(hx, 1.38, frontZ);
      headlightGroup.add(lamp);

      const glow = new THREE.Sprite(this.matHeadlightGlow);
      glow.position.set(hx, 1.38, frontZ + 0.12);
      glow.scale.set(2.4, 2.4, 1);
      headlightGroup.add(glow);

      const beam = new THREE.Mesh(beamGeo, this.matBeam);
      beam.position.set(hx, 1.25, frontZ + 6.75);
      headlightGroup.add(beam);
    }
    group.add(headlightGroup);

    // Rear red taillights (-Z side)
    const tailGroup = new THREE.Group();
    for (const tx of [-0.82, 0.82]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), this.matTaillight);
      tl.position.set(tx, 1.38, -frontZ);
      tailGroup.add(tl);

      const tg = new THREE.Sprite(this.matRedGlow);
      tg.position.set(tx, 1.38, -frontZ - 0.12);
      tg.scale.set(1.7, 1.7, 1);
      tailGroup.add(tg);
    }
    group.add(tailGroup);

    // Front bumper / cowcatcher
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.36, 0.22), this.matHazard);
    bumper.position.set(0, 0.85, frontZ + 0.06);
    group.add(bumper);

    group.visible = false;
    this.scene.add(group);
    return {
      type: 'train',
      mesh: group,
      headlightGroup,
      length,
      width,
      height: height + 0.7,
      lane: 1,
      active: false,
      moving: false,
      speed: 0,
      hornPlayed: false,
      box: new THREE.Box3(),
    };
  }

  _buildBarrierMesh() {
    const group = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
    for (const lx of [-1.05, 1.05]) {
      const leg = new THREE.Mesh(legGeo, this.matSteel);
      leg.position.set(lx, 0.58, 0);
      leg.castShadow = true;
      group.add(leg);
    }
    const boardTop = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.44, 0.16), this.matHazard);
    boardTop.position.set(0, 0.96, 0);
    boardTop.castShadow = true;
    group.add(boardTop);

    const boardLow = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 0.12), this.matSteel);
    boardLow.position.set(0, 0.42, 0);
    group.add(boardLow);

    // Amber warning beacons on top corners
    const beacons = [];
    for (const bx of [-0.96, 0.96]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), this.matBeacon);
      b.position.set(bx, 1.26, 0);
      group.add(b);
      beacons.push(b);
    }

    group.visible = false;
    this.scene.add(group);
    return {
      type: 'barrier',
      mesh: group,
      beacons,
      width: 2.35,
      height: 1.18,
      depth: 0.42,
      lane: 1,
      active: false,
      box: new THREE.Box3(),
    };
  }

  _buildGantryMesh() {
    const group = new THREE.Group();
    // Side steel columns
    const colGeo = new THREE.BoxGeometry(0.22, 2.75, 0.22);
    for (const cx of [-1.3, 1.3]) {
      const col = new THREE.Mesh(colGeo, this.matSteel);
      col.position.set(cx, 1.375, 0);
      col.castShadow = true;
      group.add(col);
    }
    // Overhead low-clearance sign beam (bottom edge at y = 1.24 so slide height 0.78 clears easily!)
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.88, 0.24), [
      this.matSteel,
      this.matSteel,
      this.matSteel,
      this.matSteel,
      this.matGantrySign,
      this.matGantrySign,
    ]);
    signBoard.position.set(0, 1.72, 0);
    signBoard.castShadow = true;
    group.add(signBoard);

    // Top truss bar
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.16, 0.28), this.matHazard);
    topBar.position.set(0, 2.66, 0);
    group.add(topBar);

    group.visible = false;
    this.scene.add(group);
    return {
      type: 'gantry',
      mesh: group,
      lane: 1,
      active: false,
      box: new THREE.Box3(),
    };
  }

  _buildCoinMesh() {
    const geo = new THREE.CylinderGeometry(0.36, 0.36, 0.08, 16);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, this.matCoin);
    mesh.visible = false;
    this.scene.add(mesh);
    return {
      mesh,
      active: false,
      baseY: 1.0,
      phase: Math.random() * Math.PI * 2,
    };
  }

  _buildPowerupMesh(kind) {
    const group = new THREE.Group();
    const coreMat = kind === 'magnet' ? this.matMagnet : this.matShield;
    const core = new THREE.Mesh(
      kind === 'magnet' ? new THREE.TorusGeometry(0.34, 0.1, 10, 18) : new THREE.OctahedronGeometry(0.38, 0),
      coreMat
    );
    group.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.54, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: kind === 'magnet' ? 0x7dd3fc : 0x6ee7b7 })
    );
    group.add(ring);
    group.visible = false;
    this.scene.add(group);
    return {
      kind,
      mesh: group,
      active: false,
      phase: Math.random() * Math.PI * 2,
    };
  }

  _initPools() {
    for (let i = 0; i < 10; i++) {
      this.trains.push(this._buildTrainMesh(i % 2 === 0 ? 15 : 19, i % 3));
    }
    for (let i = 0; i < 8; i++) {
      this.barriers.push(this._buildBarrierMesh());
    }
    for (let i = 0; i < 6; i++) {
      this.gantries.push(this._buildGantryMesh());
    }
    for (let i = 0; i < 72; i++) {
      this.coins.push(this._buildCoinMesh());
    }
    for (let i = 0; i < 2; i++) {
      this.powerups.push(this._buildPowerupMesh('magnet'));
      this.powerups.push(this._buildPowerupMesh('shield'));
    }
  }

  _acquire(pool) {
    for (const item of pool) {
      if (!item.active) return item;
    }
    return null;
  }

  _spawnCoinLine(lane, startZ, count, spacing = 2.6, baseY = 1.0, arc = false) {
    const x = CONFIG.LANE_POSITIONS[lane];
    for (let i = 0; i < count; i++) {
      const coin = this._acquire(this.coins);
      if (!coin) return;
      coin.active = true;
      coin.mesh.visible = true;
      const t = count > 1 ? i / (count - 1) : 0.5;
      const y = arc ? baseY + Math.sin(t * Math.PI) * 1.95 : baseY;
      coin.baseY = y;
      coin.mesh.position.set(x, y, startZ - i * spacing);
    }
  }

  _spawnPowerup(lane, z) {
    const wantMagnet = Math.random() > 0.48;
    const item = this.powerups.find((p) => !p.active && p.kind === (wantMagnet ? 'magnet' : 'shield'));
    if (!item) return;
    item.active = true;
    item.mesh.visible = true;
    item.mesh.position.set(CONFIG.LANE_POSITIONS[lane], 1.15, z);
  }

  _spawnWave(z, distance) {
    this.waveCount++;
    const difficulty = Math.min(1, distance / 900);
    const lanes = [0, 1, 2];
    // Shuffle lanes cleanly
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    const safeLane = lanes[0];
    const occA = lanes[1];
    const occB = lanes[2];

    const roll = Math.random();

    if (roll < 0.36) {
      // Double train canyon leaving 1 clear lane full of coins
      for (const lane of [occA, occB]) {
        const train = this._acquire(this.trains);
        if (!train) continue;
        train.active = true;
        train.lane = lane;
        train.hornPlayed = false;
        const oncoming = Math.random() < 0.25 + difficulty * 0.42;
        train.moving = oncoming;
        train.speed = oncoming ? 10 + difficulty * 9 : 0;
        train.headlightGroup.visible = true;
        train.mesh.position.set(CONFIG.LANE_POSITIONS[lane], 0, z - (oncoming ? 26 : 0));
        train.mesh.visible = true;
      }
      this._spawnCoinLine(safeLane, z + 3, 5, 2.8, 1.0, false);
    } else if (roll < 0.65) {
      // Jumpable construction barrier + overhead gantry combo
      const b = this._acquire(this.barriers);
      if (b) {
        b.active = true;
        b.lane = occA;
        b.mesh.position.set(CONFIG.LANE_POSITIONS[occA], 0, z);
        b.mesh.visible = true;
        this._spawnCoinLine(occA, z + 4.5, 4, 2.8, 1.15, true);
      }

      const g = this._acquire(this.gantries);
      if (g) {
        g.active = true;
        g.lane = occB;
        g.mesh.position.set(CONFIG.LANE_POSITIONS[occB], 0, z - 2);
        g.mesh.visible = true;
        this._spawnCoinLine(occB, z + 1, 3, 2.6, 0.58, false);
      }

      // Optional train further in safe lane? No, keep wave fair!
      if (Math.random() < 0.35) {
        this._spawnPowerup(safeLane, z - 4);
      } else {
        this._spawnCoinLine(safeLane, z + 2, 4, 2.6, 1.0, false);
      }
    } else if (roll < 0.86) {
      // Single oncoming express train + jump barrier on another lane
      const train = this._acquire(this.trains);
      if (train) {
        train.active = true;
        train.lane = occA;
        train.hornPlayed = false;
        train.moving = true;
        train.speed = 13 + difficulty * 11;
        train.headlightGroup.visible = true;
        train.mesh.position.set(CONFIG.LANE_POSITIONS[occA], 0, z - 24);
        train.mesh.visible = true;
      }
      const b = this._acquire(this.barriers);
      if (b) {
        b.active = true;
        b.lane = occB;
        b.mesh.position.set(CONFIG.LANE_POSITIONS[occB], 0, z + 1);
        b.mesh.visible = true;
      }
      this._spawnCoinLine(safeLane, z + 4, 5, 2.5, 1.0, false);
    } else {
      // Overhead gantry + coin reward lane + powerup chance
      const g = this._acquire(this.gantries);
      if (g) {
        g.active = true;
        g.lane = safeLane;
        g.mesh.position.set(CONFIG.LANE_POSITIONS[safeLane], 0, z);
        g.mesh.visible = true;
        this._spawnCoinLine(safeLane, z + 2.5, 4, 2.2, 0.58, false);
      }
      const b = this._acquire(this.barriers);
      if (b) {
        b.active = true;
        b.lane = occA;
        b.mesh.position.set(CONFIG.LANE_POSITIONS[occA], 0, z - 5);
        b.mesh.visible = true;
      }
      if (this.waveCount % 4 === 0) {
        this._spawnPowerup(occB, z - 2);
      } else {
        this._spawnCoinLine(occB, z + 3, 5, 2.6, 1.0, false);
      }
    }
  }

  update(dt, playerZ, playerPos, distance, magnetActive, onTrainHorn) {
    // Keep spawning waves well ahead of the camera
    const spawnHorizon = playerZ - 145;
    while (this.nextSpawnZ > spawnHorizon) {
      this._spawnWave(this.nextSpawnZ, distance);
      const spacing = Math.max(25, 34 - distance * 0.008);
      this.nextSpawnZ -= spacing;
    }

    const now = performance.now() * 0.001;
    const warningLanes = [false, false, false];

    // Update trains
    for (const t of this.trains) {
      if (!t.active) continue;
      if (t.moving) {
        t.mesh.position.z += t.speed * dt;
        const distAhead = playerZ - t.mesh.position.z;
        if (distAhead > 10 && distAhead < 88) {
          warningLanes[t.lane] = true;
          if (!t.hornPlayed && distAhead < 68) {
            t.hornPlayed = true;
            if (onTrainHorn) onTrainHorn();
          }
        }
      }
      // Update world Box3 with slight fair inset
      const hw = t.width * 0.45;
      const hl = t.length * 0.48;
      const p = t.mesh.position;
      t.box.min.set(p.x - hw, 0.2, p.z - hl);
      t.box.max.set(p.x + hw, t.height - 0.1, p.z + hl);

      if (p.z - t.length / 2 > playerZ + 18) {
        t.active = false;
        t.mesh.visible = false;
      }
    }

    // Update barriers & blinking amber beacons
    const blink = Math.sin(now * 9.0) > 0;
    for (const b of this.barriers) {
      if (!b.active) continue;
      const p = b.mesh.position;
      b.box.min.set(p.x - b.width * 0.46, 0, p.z - 0.24);
      b.box.max.set(p.x + b.width * 0.46, 1.12, p.z + 0.24);
      for (const bc of b.beacons) {
        bc.visible = blink;
      }
      if (p.z > playerZ + 14) {
        b.active = false;
        b.mesh.visible = false;
      }
    }

    // Update overhead gantries (low clearance: hit player unless sliding!)
    for (const g of this.gantries) {
      if (!g.active) continue;
      const p = g.mesh.position;
      // Box starts at y = 1.22 so sliding player (height 0.78) clears cleanly underneath
      g.box.min.set(p.x - 1.25, 1.22, p.z - 0.28);
      g.box.max.set(p.x + 1.25, 2.75, p.z + 0.28);
      if (p.z > playerZ + 14) {
        g.active = false;
        g.mesh.visible = false;
      }
    }

    // Update spinning coins & magnet attraction
    for (const c of this.coins) {
      if (!c.active) continue;
      c.mesh.rotation.y += dt * 3.4;
      c.mesh.position.y = c.baseY + Math.sin(now * 4.2 + c.phase) * 0.1;

      if (magnetActive) {
        const dx = playerPos.x - c.mesh.position.x;
        const dy = playerPos.y + 0.9 - c.mesh.position.y;
        const dz = playerPos.z - c.mesh.position.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < CONFIG.MAGNET_RADIUS * CONFIG.MAGNET_RADIUS) {
          const pull = Math.min(1, dt * 14);
          c.mesh.position.x += dx * pull;
          c.baseY += dy * pull;
          c.mesh.position.z += dz * pull;
        }
      }

      if (c.mesh.position.z > playerZ + 10) {
        c.active = false;
        c.mesh.visible = false;
      }
    }

    // Update power-ups
    for (const pu of this.powerups) {
      if (!pu.active) continue;
      pu.mesh.rotation.y += dt * 2.4;
      pu.mesh.rotation.x = Math.sin(now * 2.2 + pu.phase) * 0.25;
      pu.mesh.position.y = 1.2 + Math.sin(now * 3.8 + pu.phase) * 0.18;
      if (pu.mesh.position.z > playerZ + 10) {
        pu.active = false;
        pu.mesh.visible = false;
      }
    }

    return warningLanes;
  }

  checkCollections(playerPos, onCoin, onPowerup) {
    const px = playerPos.x;
    const py = playerPos.y + 0.9;
    const pz = playerPos.z;

    for (const c of this.coins) {
      if (!c.active) continue;
      const dx = px - c.mesh.position.x;
      const dy = py - c.mesh.position.y;
      const dz = pz - c.mesh.position.z;
      if (dx * dx + dy * dy + dz * dz < 1.35 * 1.35) {
        c.active = false;
        c.mesh.visible = false;
        onCoin();
      }
    }

    for (const pu of this.powerups) {
      if (!pu.active) continue;
      const dx = px - pu.mesh.position.x;
      const dy = py - pu.mesh.position.y;
      const dz = pz - pu.mesh.position.z;
      if (dx * dx + dy * dy + dz * dz < 1.5 * 1.5) {
        pu.active = false;
        pu.mesh.visible = false;
        onPowerup(pu.kind);
      }
    }
  }

  checkCollisions(playerBox) {
    for (const t of this.trains) {
      if (t.active && playerBox.intersectsBox(t.box)) {
        return { hit: true, obj: t };
      }
    }
    for (const b of this.barriers) {
      if (b.active && playerBox.intersectsBox(b.box)) {
        return { hit: true, obj: b };
      }
    }
    for (const g of this.gantries) {
      if (g.active && playerBox.intersectsBox(g.box)) {
        return { hit: true, obj: g };
      }
    }
    return { hit: false, obj: null };
  }

  deactivateObstacle(obj) {
    if (!obj) return;
    obj.active = false;
    obj.mesh.visible = false;
  }

  reset() {
    for (const pool of [this.trains, this.barriers, this.gantries, this.coins, this.powerups]) {
      for (const item of pool) {
        item.active = false;
        item.mesh.visible = false;
      }
    }
    this.nextSpawnZ = -44;
    this.waveCount = 0;
  }
}
