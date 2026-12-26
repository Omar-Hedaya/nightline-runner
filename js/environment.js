import * as THREE from 'three';
import { CONFIG } from './config.js';

export class EnvironmentManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunks = [];
    this.pooledLights = [];
    this.rain = null;
    this.rainPositions = null;
    this.skylineGroup = null;
    this.skyDome = null;

    this._initMaterials();
    this._buildSkyDome();
    this._buildTrackChunks();
    this._buildPooledLights();
    this._buildSkyline();
    this._buildRain();
  }

  _initMaterials() {
    this.matGravel = new THREE.MeshStandardMaterial({
      map: this.textures.gravel.map,
      bumpMap: this.textures.gravel.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.gravel.roughnessMap,
      roughness: 0.88,
      metalness: 0.08,
    });

    this.matConcrete = new THREE.MeshStandardMaterial({
      map: this.textures.concrete.map,
      bumpMap: this.textures.concrete.bumpMap,
      bumpScale: 0.06,
      roughnessMap: this.textures.concrete.roughnessMap,
      roughness: 0.72,
      metalness: 0.12,
    });

    this.matTactile = new THREE.MeshStandardMaterial({
      map: this.textures.tactileYellow.map,
      bumpMap: this.textures.tactileYellow.bumpMap,
      bumpScale: 0.05,
      roughness: 0.55,
      metalness: 0.05,
    });

    this.matWood = new THREE.MeshStandardMaterial({
      map: this.textures.wood.map,
      bumpMap: this.textures.wood.bumpMap,
      bumpScale: 0.05,
      roughness: 0.82,
      metalness: 0.04,
    });

    // Shiny wet steel rails
    this.matRail = new THREE.MeshStandardMaterial({
      color: 0xaab4c2,
      roughness: 0.22,
      metalness: 0.9,
    });

    this.matDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x262d38,
      roughness: 0.45,
      metalness: 0.78,
    });

    this.matWire = new THREE.MeshBasicMaterial({
      color: 0x1b2230,
    });

    this.matLampBulb = new THREE.MeshBasicMaterial({
      color: 0xffd58a,
    });

    this.matStripCyan = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
    });

    this.matSignA = new THREE.MeshStandardMaterial({
      map: this.textures.stationSignA,
      emissiveMap: this.textures.stationSignA,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.85,
      roughness: 0.35,
    });

    this.matSignB = new THREE.MeshStandardMaterial({
      map: this.textures.stationSignB,
      emissiveMap: this.textures.stationSignB,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.85,
      roughness: 0.35,
    });

    this.matWarmGlow = new THREE.SpriteMaterial({
      map: this.textures.warmGlow,
      color: 0xffc870,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.matWall = new THREE.MeshStandardMaterial({
      color: 0x1c212b,
      roughness: 0.85,
      metalness: 0.12,
    });
  }

  _buildSkyDome() {
    const geo = new THREE.SphereGeometry(280, 24, 16);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.skyDome,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDome);
  }

  _buildTrackChunks() {
    const len = CONFIG.CHUNK_LENGTH;
    const ballastGeo = new THREE.BoxGeometry(10.6, 0.25, len);
    const platformGeo = new THREE.BoxGeometry(CONFIG.PLATFORM_WIDTH, CONFIG.PLATFORM_HEIGHT, len);
    const tactileGeo = new THREE.BoxGeometry(0.45, 0.03, len);
    const railGeo = new THREE.BoxGeometry(0.11, 0.16, len);
    const sleeperGeo = new THREE.BoxGeometry(2.15, 0.1, 0.28);
    const wallGeo = new THREE.BoxGeometry(0.5, 5.4, len);
    const mastGeo = new THREE.BoxGeometry(0.24, 6.9, 0.24);
    const armGeo = new THREE.BoxGeometry(12.2, 0.18, 0.18);
    const wireGeo = new THREE.CylinderGeometry(0.022, 0.022, len, 4);
    wireGeo.rotateX(Math.PI / 2);

    const lampPoleGeo = new THREE.CylinderGeometry(0.07, 0.11, 4.9, 6);
    const lampHeadGeo = new THREE.BoxGeometry(0.75, 0.14, 0.34);
    const lampBulbGeo = new THREE.BoxGeometry(0.62, 0.06, 0.24);
    const shelterRoofGeo = new THREE.BoxGeometry(3.8, 0.22, 16);
    const shelterPillarGeo = new THREE.BoxGeometry(0.2, 3.2, 0.2);
    const signGeo = new THREE.BoxGeometry(3.0, 0.78, 0.12);

    const sleepersPerLane = 28;
    const totalSleepers = sleepersPerLane * CONFIG.LANE_COUNT;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < CONFIG.CHUNK_COUNT; i++) {
      const chunk = new THREE.Group();

      // Gravel ballast bed
      const ballast = new THREE.Mesh(ballastGeo, this.matGravel);
      ballast.position.y = -0.14;
      ballast.receiveShadow = true;
      chunk.add(ballast);

      // Wooden sleepers via InstancedMesh for optimal mobile draw calls
      const sleepers = new THREE.InstancedMesh(sleeperGeo, this.matWood, totalSleepers);
      sleepers.receiveShadow = true;
      let idx = 0;
      for (const laneX of CONFIG.LANE_POSITIONS) {
        for (let s = 0; s < sleepersPerLane; s++) {
          const sz = -len / 2 + (s + 0.5) * (len / sleepersPerLane);
          dummy.position.set(laneX, -0.01, sz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          sleepers.setMatrixAt(idx++, dummy.matrix);
        }
      }
      sleepers.instanceMatrix.needsUpdate = true;
      chunk.add(sleepers);

      // Metallic rails (2 per lane)
      for (const laneX of CONFIG.LANE_POSITIONS) {
        for (const offset of [-0.72, 0.72]) {
          const rail = new THREE.Mesh(railGeo, this.matRail);
          rail.position.set(laneX + offset, 0.09, 0);
          rail.receiveShadow = true;
          chunk.add(rail);
        }

        // Overhead catenary electric contact wire
        const wire = new THREE.Mesh(wireGeo, this.matWire);
        wire.position.set(laneX, 5.75, 0);
        chunk.add(wire);
        const carrierWire = new THREE.Mesh(wireGeo, this.matWire);
        carrierWire.position.set(laneX, 6.28, 0);
        chunk.add(carrierWire);
      }

      // Left & Right raised concrete platforms + yellow tactile strips + back walls
      for (const side of [-1, 1]) {
        const px = side * CONFIG.PLATFORM_X;
        const platform = new THREE.Mesh(platformGeo, this.matConcrete);
        platform.position.set(px, CONFIG.PLATFORM_HEIGHT / 2 - 0.12, 0);
        platform.receiveShadow = true;
        chunk.add(platform);

        // Tactile warning strip along platform edge
        const tactile = new THREE.Mesh(tactileGeo, this.matTactile);
        tactile.position.set(side * (CONFIG.PLATFORM_X - CONFIG.PLATFORM_WIDTH / 2 + 0.34), CONFIG.PLATFORM_HEIGHT - 0.11, 0);
        tactile.receiveShadow = true;
        chunk.add(tactile);

        // Retaining concrete wall behind platform
        const wall = new THREE.Mesh(wallGeo, this.matWall);
        wall.position.set(side * (CONFIG.PLATFORM_X + CONFIG.PLATFORM_WIDTH / 2 + 0.2), 2.5, 0);
        chunk.add(wall);

        // Streetlamps (2 per side per chunk)
        for (const lz of [-10, 10]) {
          const poleX = side * (CONFIG.PLATFORM_X - 0.9);
          const pole = new THREE.Mesh(lampPoleGeo, this.matDarkSteel);
          pole.position.set(poleX, CONFIG.PLATFORM_HEIGHT + 2.3, lz);
          chunk.add(pole);

          const head = new THREE.Mesh(lampHeadGeo, this.matDarkSteel);
          head.position.set(poleX - side * 0.45, CONFIG.PLATFORM_HEIGHT + 4.72, lz);
          chunk.add(head);

          const bulb = new THREE.Mesh(lampBulbGeo, this.matLampBulb);
          bulb.position.set(poleX - side * 0.45, CONFIG.PLATFORM_HEIGHT + 4.64, lz);
          chunk.add(bulb);

          const glow = new THREE.Sprite(this.matWarmGlow);
          glow.position.set(poleX - side * 0.45, CONFIG.PLATFORM_HEIGHT + 4.5, lz);
          glow.scale.set(4.2, 4.2, 1);
          chunk.add(glow);
        }

        // Station shelter canopy on alternating chunks
        if (i % 2 === (side === -1 ? 0 : 1)) {
          const roof = new THREE.Mesh(shelterRoofGeo, this.matDarkSteel);
          roof.position.set(side * (CONFIG.PLATFORM_X + 0.25), CONFIG.PLATFORM_HEIGHT + 3.15, 0);
          roof.castShadow = false;
          roof.receiveShadow = true;
          chunk.add(roof);

          // Glowing cyan canopy underside strip
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 15.2), this.matStripCyan);
          strip.position.set(side * (CONFIG.PLATFORM_X - 1.2), CONFIG.PLATFORM_HEIGHT + 3.01, 0);
          chunk.add(strip);

          for (const pz of [-6.4, 6.4]) {
            const pil = new THREE.Mesh(shelterPillarGeo, this.matDarkSteel);
            pil.position.set(side * (CONFIG.PLATFORM_X + 1.15), CONFIG.PLATFORM_HEIGHT + 1.5, pz);
            chunk.add(pil);
          }

          // Station name signage
          const signMat = i % 4 === 0 ? this.matSignA : this.matSignB;
          const sign = new THREE.Mesh(signGeo, signMat);
          sign.position.set(side * (CONFIG.PLATFORM_X - 1.45), CONFIG.PLATFORM_HEIGHT + 2.55, 0);
          sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          chunk.add(sign);
        }
      }

      // Overhead catenary portal gantry (1 per chunk)
      const portalZ = -len / 2 + 4;
      for (const side of [-1, 1]) {
        const mast = new THREE.Mesh(mastGeo, this.matDarkSteel);
        mast.position.set(side * 5.6, 3.35, portalZ);
        chunk.add(mast);
      }
      const crossBeam = new THREE.Mesh(armGeo, this.matDarkSteel);
      crossBeam.position.set(0, 6.45, portalZ);
      chunk.add(crossBeam);

      // Position chunk extending down -Z
      chunk.position.z = -i * len;
      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  _buildPooledLights() {
    // 4 warm streetlamp PointLights that leapfrog forward with the player for zero perf penalty
    const offsets = [
      { x: -5.4, z: -6 },
      { x: 5.4, z: -22 },
      { x: -5.4, z: -38 },
      { x: 5.4, z: -54 },
    ];
    for (const off of offsets) {
      const light = new THREE.PointLight(0xffb866, 26, 26, 1.55);
      light.position.set(off.x, 5.4, off.z);
      this.scene.add(light);
      this.pooledLights.push({ light, x: off.x });
    }
  }

  _buildSkyline() {
    this.skylineGroup = new THREE.Group();
    const matA = new THREE.MeshStandardMaterial({
      map: this.textures.cityA.map,
      emissiveMap: this.textures.cityA.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.9,
      roughness: 0.9,
    });
    const matB = new THREE.MeshStandardMaterial({
      map: this.textures.cityB.map,
      emissiveMap: this.textures.cityB.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.85,
      roughness: 0.9,
    });

    // Distant silhouette towers framing the tracks on the left, right, and horizon
    const towers = [
      { x: -42, z: -155, w: 20, h: 68, d: 20, m: matA },
      { x: -24, z: -175, w: 18, h: 86, d: 18, m: matB },
      { x: -6, z: -195, w: 24, h: 62, d: 20, m: matA },
      { x: 18, z: -185, w: 22, h: 94, d: 20, m: matB },
      { x: 42, z: -165, w: 20, h: 72, d: 20, m: matA },
      { x: -58, z: -115, w: 18, h: 52, d: 18, m: matB },
      { x: 56, z: -120, w: 20, h: 58, d: 18, m: matA },
      { x: -34, z: -128, w: 14, h: 42, d: 14, m: matA },
      { x: 34, z: -132, w: 14, h: 46, d: 14, m: matB },
    ];
    for (const t of towers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), t.m);
      mesh.position.set(t.x, t.h / 2 - 4, t.z);
      this.skylineGroup.add(mesh);

      // Blinking red aviation beacon on tallest towers
      if (t.h > 70) {
        const beacon = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.textures.redGlow,
            color: 0xff3b3b,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
          })
        );
        beacon.position.set(t.x, t.h - 2, t.z);
        beacon.scale.set(4.5, 4.5, 1);
        this.skylineGroup.add(beacon);
      }
    }
    this.scene.add(this.skylineGroup);
  }

  _buildRain() {
    const count = 420;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = Math.random() * 16;
      const z = -Math.random() * 48 + 8;
      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x - 0.08;
      positions[idx + 4] = y - 0.85;
      positions[idx + 5] = z + 0.14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x9ec5f0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rain = new THREE.LineSegments(geo, mat);
    this.rainPositions = positions;
    this.scene.add(this.rain);
  }

  update(dt, playerZ) {
    const len = CONFIG.CHUNK_LENGTH;
    const totalLen = len * CONFIG.CHUNK_COUNT;

    // Recycle chunks that fall behind camera
    for (const chunk of this.chunks) {
      if (chunk.position.z - len / 2 > playerZ + 18) {
        chunk.position.z -= totalLen;
      }
    }

    // Move sky dome & skyline with player so horizon feels infinite
    this.skyDome.position.set(0, 0, playerZ);
    this.skylineGroup.position.set(0, 0, playerZ);

    // Leapfrog pooled streetlamp lights near player
    const spacing = 18;
    const baseZ = Math.floor(playerZ / spacing) * spacing;
    for (let i = 0; i < this.pooledLights.length; i++) {
      this.pooledLights[i].light.position.z = baseZ - i * spacing;
    }

    // Update falling rain particles around player
    const pos = this.rainPositions;
    const fallSpeed = 28 * dt;
    const count = pos.length / 6;
    for (let i = 0; i < count; i++) {
      const idx = i * 6;
      pos[idx + 1] -= fallSpeed;
      pos[idx + 4] -= fallSpeed;
      if (pos[idx + 1] < -0.5) {
        const nx = (Math.random() - 0.5) * 26;
        const ny = 14 + Math.random() * 4;
        const nz = playerZ - Math.random() * 46 + 8;
        pos[idx] = nx;
        pos[idx + 1] = ny;
        pos[idx + 2] = nz;
        pos[idx + 3] = nx - 0.08;
        pos[idx + 4] = ny - 0.85;
        pos[idx + 5] = nz + 0.14;
      }
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  reset() {
    const len = CONFIG.CHUNK_LENGTH;
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].position.z = -i * len;
    }
    this.skyDome.position.set(0, 0, 0);
    this.skylineGroup.position.set(0, 0, 0);
  }
}
