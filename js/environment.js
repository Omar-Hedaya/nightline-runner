import * as THREE from 'three';
import { CONFIG } from './config.js';

export const ZONES = [
  {
    name: 'RAIL YARD',
    fogColor: new THREE.Color(0x9bc7f0),
    fogDensity: 0.0046,
    sunColor: new THREE.Color(0xfff1d6),
    sunIntensity: 2.35,
    hemiSky: new THREE.Color(0x9bd0ff),
    hemiGround: new THREE.Color(0x8a7d6c),
    hemiIntensity: 1.05,
    envIntensity: 0.95,
    skyTint: new THREE.Color(0xffffff),
  },
  {
    name: 'OVERPASS BRIDGE',
    fogColor: new THREE.Color(0xd2e4f4),
    fogDensity: 0.0056,
    sunColor: new THREE.Color(0xfff6e8),
    sunIntensity: 2.65,
    hemiSky: new THREE.Color(0xbce0ff),
    hemiGround: new THREE.Color(0x9ca3af),
    hemiIntensity: 1.2,
    envIntensity: 1.15,
    skyTint: new THREE.Color(0xf0f8ff),
  },
  {
    name: 'METRO TUNNEL',
    fogColor: new THREE.Color(0x1f2a3a),
    fogDensity: 0.0175,
    sunColor: new THREE.Color(0xffdfa8),
    sunIntensity: 0.45,
    hemiSky: new THREE.Color(0x475569),
    hemiGround: new THREE.Color(0x27272a),
    hemiIntensity: 0.55,
    envIntensity: 0.28,
    skyTint: new THREE.Color(0x2d3748),
  },
];

export class EnvironmentManager {
  constructor(scene, renderer, textures) {
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.chunks = [];
    this.tunnelGroups = [];
    this.bridgeRailGroups = [];
    this.pooledLights = [];
    this.skylineGroup = null;
    this.skyDome = null;
    this.skyMat = null;

    // Pooled 3D dust puff sprites
    this.dustPool = [];
    this.activeZoneIndex = 0;

    // Build procedural PMREM environment map from daytime sky dome
    this._setupEnvironmentMap();
    this._initMaterials();
    this._buildSkyDome();
    this._buildTrackChunks();
    this._buildTunnelLights();
    this._buildSkyline();
    this._initDustPool();
  }

  _setupEnvironmentMap() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(this.textures.skyDome);
      this.scene.environment = envRT.texture;
      this.envTexture = envRT.texture;
      pmrem.dispose();
    } catch (err) {
      console.warn('PMREM environment map skipped:', err);
    }
  }

  _initMaterials() {
    this.matGravel = new THREE.MeshStandardMaterial({
      map: this.textures.gravel.map,
      bumpMap: this.textures.gravel.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.gravel.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    });

    this.matConcrete = new THREE.MeshStandardMaterial({
      map: this.textures.concrete.map,
      bumpMap: this.textures.concrete.bumpMap,
      bumpScale: 0.06,
      roughnessMap: this.textures.concrete.roughnessMap,
      roughness: 0.72,
      metalness: 0.1,
    });

    this.matTactile = new THREE.MeshStandardMaterial({
      map: this.textures.tactileYellow.map,
      bumpMap: this.textures.tactileYellow.bumpMap,
      bumpScale: 0.05,
      roughness: 0.52,
      metalness: 0.05,
    });

    this.matWood = new THREE.MeshStandardMaterial({
      map: this.textures.wood.map,
      bumpMap: this.textures.wood.bumpMap,
      bumpScale: 0.05,
      roughness: 0.84,
      metalness: 0.04,
    });

    // Shiny wet steel rails reflecting sky & train headlights
    this.matRail = new THREE.MeshStandardMaterial({
      color: 0xd0d7e2,
      roughness: 0.16,
      metalness: 0.94,
      envMapIntensity: 1.5,
    });

    this.matDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.42,
      metalness: 0.75,
    });

    this.matBridgeRail = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.36,
      metalness: 0.78,
    });

    this.matTunnelWall = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.86,
      metalness: 0.12,
      side: THREE.BackSide,
    });

    this.matTunnelStrip = new THREE.MeshBasicMaterial({
      color: 0xffe4a8,
    });

    this.matWire = new THREE.MeshBasicMaterial({
      color: 0x334155,
    });

    this.matSignA = new THREE.MeshStandardMaterial({
      map: this.textures.stationSignA,
      roughness: 0.35,
      metalness: 0.08,
    });

    this.matSignB = new THREE.MeshStandardMaterial({
      map: this.textures.stationSignB,
      roughness: 0.35,
      metalness: 0.08,
    });

    this.matWall = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.84,
      metalness: 0.08,
    });

    this.matStripBlue = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    });
  }

  _buildSkyDome() {
    const geo = new THREE.SphereGeometry(280, 32, 20);
    this.skyMat = new THREE.MeshBasicMaterial({
      map: this.textures.skyDome,
      color: 0xffffff,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(geo, this.skyMat);
    this.scene.add(this.skyDome);
  }

  _buildTrackChunks() {
    const len = CONFIG.CHUNK_LENGTH;
    const ballastGeo = new THREE.BoxGeometry(10.6, 0.25, len);
    const platformGeo = new THREE.BoxGeometry(CONFIG.PLATFORM_WIDTH, CONFIG.PLATFORM_HEIGHT, len);
    const tactileGeo = new THREE.BoxGeometry(0.45, 0.03, len);
    const railGeo = new THREE.BoxGeometry(0.11, 0.16, len);
    const sleeperGeo = new THREE.BoxGeometry(2.15, 0.1, 0.28);
    const wallGeo = new THREE.BoxGeometry(0.5, 4.6, len);
    const mastGeo = new THREE.BoxGeometry(0.24, 6.9, 0.24);
    const armGeo = new THREE.BoxGeometry(12.2, 0.18, 0.18);
    const wireGeo = new THREE.CylinderGeometry(0.022, 0.022, len, 4);
    wireGeo.rotateX(Math.PI / 2);

    const shelterRoofGeo = new THREE.BoxGeometry(3.8, 0.2, 16);
    const shelterPillarGeo = new THREE.BoxGeometry(0.18, 3.2, 0.18);
    const signGeo = new THREE.BoxGeometry(3.0, 0.78, 0.12);

    // Tunnel vault shell & overhead warm strip lamps (toggled dynamically per zone)
    const tunnelGeo = new THREE.CylinderGeometry(8.2, 8.2, len, 18, 1, true, 0, Math.PI);
    tunnelGeo.rotateX(Math.PI / 2);
    tunnelGeo.rotateZ(Math.PI / 2);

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

      // Wooden sleepers (InstancedMesh)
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

      // Metallic rails + catenary overhead wires
      for (const laneX of CONFIG.LANE_POSITIONS) {
        for (const offset of [-0.72, 0.72]) {
          const rail = new THREE.Mesh(railGeo, this.matRail);
          rail.position.set(laneX + offset, 0.09, 0);
          rail.receiveShadow = true;
          chunk.add(rail);
        }

        const wire = new THREE.Mesh(wireGeo, this.matWire);
        wire.position.set(laneX, 5.75, 0);
        chunk.add(wire);
        const carrierWire = new THREE.Mesh(wireGeo, this.matWire);
        carrierWire.position.set(laneX, 6.28, 0);
        chunk.add(carrierWire);
      }

      // Left & Right concrete platforms
      const bridgeRails = new THREE.Group();
      bridgeRails.visible = false;
      chunk.add(bridgeRails);

      for (const side of [-1, 1]) {
        const px = side * CONFIG.PLATFORM_X;
        const platform = new THREE.Mesh(platformGeo, this.matConcrete);
        platform.position.set(px, CONFIG.PLATFORM_HEIGHT / 2 - 0.12, 0);
        platform.receiveShadow = true;
        chunk.add(platform);

        const tactile = new THREE.Mesh(tactileGeo, this.matTactile);
        tactile.position.set(
          side * (CONFIG.PLATFORM_X - CONFIG.PLATFORM_WIDTH / 2 + 0.34),
          CONFIG.PLATFORM_HEIGHT - 0.11,
          0
        );
        tactile.receiveShadow = true;
        chunk.add(tactile);

        // Low outer concrete parapet wall (shows open skyline above!)
        const wall = new THREE.Mesh(wallGeo, this.matWall);
        wall.position.set(side * (CONFIG.PLATFORM_X + CONFIG.PLATFORM_WIDTH / 2 + 0.2), 1.4, 0);
        wall.scale.y = 0.55;
        wall.receiveShadow = true;
        chunk.add(wall);

        // Overpass bridge steel safety railings (shown in Zone 1)
        const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, len), this.matBridgeRail);
        railBar.position.set(side * (CONFIG.PLATFORM_X + CONFIG.PLATFORM_WIDTH / 2 + 0.15), 3.3, 0);
        bridgeRails.add(railBar);
        for (let rz = -16; rz <= 16; rz += 8) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), this.matBridgeRail);
          post.position.set(side * (CONFIG.PLATFORM_X + CONFIG.PLATFORM_WIDTH / 2 + 0.15), 2.65, rz);
          bridgeRails.add(post);
        }

        // Modern station shelter canopy on alternating chunks
        if (i % 2 === (side === -1 ? 0 : 1)) {
          const roof = new THREE.Mesh(shelterRoofGeo, this.matDarkSteel);
          roof.position.set(side * (CONFIG.PLATFORM_X + 0.25), CONFIG.PLATFORM_HEIGHT + 3.15, 0);
          roof.receiveShadow = true;
          chunk.add(roof);

          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 15.2), this.matStripBlue);
          strip.position.set(side * (CONFIG.PLATFORM_X - 1.2), CONFIG.PLATFORM_HEIGHT + 3.01, 0);
          chunk.add(strip);

          for (const pz of [-6.4, 6.4]) {
            const pil = new THREE.Mesh(shelterPillarGeo, this.matDarkSteel);
            pil.position.set(side * (CONFIG.PLATFORM_X + 1.15), CONFIG.PLATFORM_HEIGHT + 1.5, pz);
            chunk.add(pil);
          }

          const signMat = i % 4 === 0 ? this.matSignA : this.matSignB;
          const sign = new THREE.Mesh(signGeo, signMat);
          sign.position.set(side * (CONFIG.PLATFORM_X - 1.45), CONFIG.PLATFORM_HEIGHT + 2.55, 0);
          sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          chunk.add(sign);
        }
      }
      this.bridgeRailGroups.push(bridgeRails);

      // Overhead catenary portal gantry
      const portalZ = -len / 2 + 4;
      for (const side of [-1, 1]) {
        const mast = new THREE.Mesh(mastGeo, this.matDarkSteel);
        mast.position.set(side * 5.6, 3.35, portalZ);
        chunk.add(mast);
      }
      const crossBeam = new THREE.Mesh(armGeo, this.matDarkSteel);
      crossBeam.position.set(0, 6.45, portalZ);
      chunk.add(crossBeam);

      // Tunnel vault group (visible in Zone 2)
      const tunnel = new THREE.Group();
      const shell = new THREE.Mesh(tunnelGeo, this.matTunnelWall);
      shell.position.y = 0.0;
      tunnel.add(shell);
      for (let tz = -15; tz <= 15; tz += 10) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.45), this.matTunnelStrip);
        lamp.position.set(0, 7.65, tz);
        tunnel.add(lamp);
      }
      tunnel.visible = false;
      chunk.add(tunnel);
      this.tunnelGroups.push(tunnel);

      chunk.position.z = -i * len;
      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  _buildTunnelLights() {
    // 2 pooled warm overhead PointLights activated inside the tunnel zone
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffdca0, 0, 32, 1.4);
      light.position.set(0, 6.2, -16 - i * 24);
      this.scene.add(light);
      this.pooledLights.push(light);
    }
  }

  _buildSkyline() {
    this.skylineGroup = new THREE.Group();
    const matA = new THREE.MeshStandardMaterial({
      map: this.textures.cityA.map,
      roughnessMap: this.textures.cityA.roughnessMap,
      roughness: 0.72,
      metalness: 0.25,
    });
    const matB = new THREE.MeshStandardMaterial({
      map: this.textures.cityB.map,
      roughnessMap: this.textures.cityB.roughnessMap,
      roughness: 0.68,
      metalness: 0.3,
    });

    const towers = [
      { x: -46, z: -155, w: 22, h: 66, d: 20, m: matA },
      { x: -24, z: -178, w: 18, h: 88, d: 18, m: matB },
      { x: -2, z: -198, w: 26, h: 62, d: 20, m: matA },
      { x: 22, z: -186, w: 22, h: 96, d: 20, m: matB },
      { x: 46, z: -165, w: 20, h: 72, d: 20, m: matA },
      { x: -62, z: -115, w: 18, h: 52, d: 18, m: matB },
      { x: 60, z: -120, w: 20, h: 58, d: 18, m: matA },
      { x: -34, z: -128, w: 14, h: 42, d: 14, m: matA },
      { x: 34, z: -132, w: 14, h: 46, d: 14, m: matB },
    ];
    for (const t of towers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), t.m);
      mesh.position.set(t.x, t.h / 2 - 4, t.z);
      this.skylineGroup.add(mesh);
    }
    this.scene.add(this.skylineGroup);
  }

  _normalizeProp(scene, targetHeight, { castShadow = false, receiveShadow = false } = {}) {
    scene.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = castShadow;
      child.receiveShadow = receiveShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
          m.envMapIntensity = 0.85;
        }
      }
    });
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.001) {
      scene.scale.setScalar(targetHeight / size.y);
      scene.updateMatrixWorld(true);
    }
    const finalBox = new THREE.Box3().setFromObject(scene);
    const center = new THREE.Vector3();
    finalBox.getCenter(center);
    scene.position.x -= center.x;
    scene.position.z -= center.z;
    scene.position.y -= finalBox.min.y;

    const wrapper = new THREE.Group();
    wrapper.add(scene);
    return wrapper;
  }

  /**
   * Load the 5 free CC0 GLB props into ./assets/props/ and clone them efficiently
   * across pooled chunks (reusing geometries/materials, shadows enabled selectively
   * on foreground platform props only for smooth 60 FPS on mid-range Android).
   */
  async loadProps() {
    try {
      const { GLTFLoader } = await import(
        'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/GLTFLoader.js'
      );
      const loader = new GLTFLoader();

      const [lampGltf, signalGltf, benchGltf, b6Gltf, bLargeGltf] = await Promise.allSettled([
        loader.loadAsync('./assets/props/streetlight_double.glb'),
        loader.loadAsync('./assets/props/traffic_light.glb'),
        loader.loadAsync('./assets/props/bench.glb'),
        loader.loadAsync('./assets/props/building_6story.glb'),
        loader.loadAsync('./assets/props/building_large.glb'),
      ]);

      const platformTopY = CONFIG.PLATFORM_HEIGHT - 0.12;
      this.propGroups = this.propGroups || [];

      const lampTmpl =
        lampGltf.status === 'fulfilled'
          ? this._normalizeProp(lampGltf.value.scene, 5.2, { castShadow: true, receiveShadow: false })
          : null;
      const signalTmpl =
        signalGltf.status === 'fulfilled'
          ? this._normalizeProp(signalGltf.value.scene, 4.1, { castShadow: false, receiveShadow: false })
          : null;
      const benchTmpl =
        benchGltf.status === 'fulfilled'
          ? this._normalizeProp(benchGltf.value.scene, 0.88, { castShadow: true, receiveShadow: true })
          : null;

      // Place foreground platform props across all pooled scrolling chunks
      if (lampTmpl || signalTmpl || benchTmpl) {
        for (let i = 0; i < this.chunks.length; i++) {
          const chunk = this.chunks[i];
          const group = new THREE.Group();
          for (const side of [-1, 1]) {
            if (lampTmpl) {
              for (const lz of [-11, 11]) {
                const lamp = lampTmpl.clone(true);
                lamp.position.set(side * (CONFIG.PLATFORM_X - 0.6), platformTopY, lz);
                lamp.rotation.y = Math.PI / 2;
                group.add(lamp);
              }
            }
            if (benchTmpl) {
              const bench = benchTmpl.clone(true);
              bench.position.set(side * (CONFIG.PLATFORM_X + 0.35), platformTopY, 0);
              bench.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
              group.add(bench);
            }
            if (signalTmpl && i % 2 === 0) {
              const sig = signalTmpl.clone(true);
              sig.position.set(side * (CONFIG.PLATFORM_X - 1.55), platformTopY, -16);
              sig.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
              group.add(sig);
            }
          }
          chunk.add(group);
          this.propGroups.push(group);
        }
      }

      // Flank the distant skyline with detailed CC0 urban buildings (no shadow casting for 60 FPS)
      const b6Tmpl =
        b6Gltf.status === 'fulfilled'
          ? this._normalizeProp(b6Gltf.value.scene, 28, { castShadow: false, receiveShadow: false })
          : null;
      const bLargeTmpl =
        bLargeGltf.status === 'fulfilled'
          ? this._normalizeProp(bLargeGltf.value.scene, 36, { castShadow: false, receiveShadow: false })
          : null;

      if (b6Tmpl || bLargeTmpl) {
        const placements = [
          { x: -25, z: -76, s: 1.0, ry: Math.PI / 2, tmpl: b6Tmpl },
          { x: 25, z: -84, s: 1.05, ry: -Math.PI / 2, tmpl: bLargeTmpl },
          { x: -27, z: -112, s: 1.15, ry: 0.2, tmpl: bLargeTmpl },
          { x: 27, z: -120, s: 1.08, ry: -0.25, tmpl: b6Tmpl },
        ];
        for (const p of placements) {
          if (!p.tmpl) continue;
          const b = p.tmpl.clone(true);
          b.position.set(p.x, -0.5, p.z);
          b.scale.setScalar(p.s);
          b.rotation.y = p.ry;
          this.skylineGroup.add(b);
        }
      }

      console.info(
        `[NIGHTLINE] Props loaded: lamp=${lampGltf.status}, signal=${signalGltf.status}, bench=${benchGltf.status}, b6=${b6Gltf.status}, bLarge=${bLargeGltf.status}`
      );
      return true;
    } catch (err) {
      console.warn('GLB props unavailable, keeping procedural props:', err);
      return false;
    }
  }

  _initDustPool() {
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.dustPuff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.dustPool.push({
        sprite,
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.45,
        startScale: 0.4,
        endScale: 1.4,
        active: false,
      });
    }
  }

  spawnDustBurst(x, y, z, count = 6, scaleMult = 1.0) {
    let spawned = 0;
    for (const p of this.dustPool) {
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life = 0.34 + Math.random() * 0.22;
      p.startScale = (0.32 + Math.random() * 0.16) * scaleMult;
      p.endScale = (1.05 + Math.random() * 0.45) * scaleMult;
      p.sprite.position.set(
        x + (Math.random() - 0.5) * 0.55,
        y + 0.12 + Math.random() * 0.1,
        z + (Math.random() - 0.5) * 0.4
      );
      p.vel.set(
        (Math.random() - 0.5) * 2.6,
        0.9 + Math.random() * 1.4,
        (Math.random() - 0.2) * 1.5
      );
      p.sprite.scale.setScalar(p.startScale);
      p.sprite.material.opacity = 0.65;
      p.sprite.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  _updateDust(dt) {
    for (const p of this.dustPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.92);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.setScalar(s);
      p.sprite.material.opacity = (1 - t) * 0.62;
    }
  }

  update(dt, playerZ, distance, lighting, onZoneChange) {
    const len = CONFIG.CHUNK_LENGTH;
    const totalLen = len * CONFIG.CHUNK_COUNT;

    // Recycle chunks behind camera
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk.position.z - len / 2 > playerZ + 18) {
        chunk.position.z -= totalLen;
      }
    }

    // Dynamic zone transition every CONFIG.ZONE_LENGTH meters
    const zoneIndex = Math.floor(distance / CONFIG.ZONE_LENGTH) % ZONES.length;
    if (zoneIndex !== this.activeZoneIndex) {
      this.activeZoneIndex = zoneIndex;
      if (onZoneChange) onZoneChange(ZONES[zoneIndex].name, zoneIndex);
    }

    const target = ZONES[zoneIndex];
    const blend = Math.min(1, dt * 1.8);
    this.scene.fog.color.lerp(target.fogColor, blend);
    this.scene.background.copy(this.scene.fog.color);
    this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, target.fogDensity, blend);
    this.skyMat.color.lerp(target.skyTint, blend);

    if (lighting) {
      lighting.dirLight.color.lerp(target.sunColor, blend);
      lighting.dirLight.intensity = THREE.MathUtils.lerp(lighting.dirLight.intensity, target.sunIntensity, blend);
      lighting.hemi.color.lerp(target.hemiSky, blend);
      lighting.hemi.groundColor.lerp(target.hemiGround, blend);
      lighting.hemi.intensity = THREE.MathUtils.lerp(lighting.hemi.intensity, target.hemiIntensity, blend);
      this.scene.environmentIntensity = THREE.MathUtils.lerp(
        this.scene.environmentIntensity ?? 1,
        target.envIntensity,
        blend
      );
    }

    // Toggle structural zone props (tunnel arches in Zone 2, bridge guard rails in Zone 1)
    const inTunnel = zoneIndex === 2;
    const onBridge = zoneIndex === 1;
    for (let i = 0; i < this.tunnelGroups.length; i++) {
      this.tunnelGroups[i].visible = inTunnel;
      this.bridgeRailGroups[i].visible = onBridge;
    }
    if (this.propGroups) {
      for (let i = 0; i < this.propGroups.length; i++) {
        this.propGroups[i].visible = !inTunnel;
      }
    }
    this.skylineGroup.visible = !inTunnel;

    // Activate warm overhead tunnel point lights inside Zone 2
    for (let i = 0; i < this.pooledLights.length; i++) {
      const targetInt = inTunnel ? 32 : 0;
      this.pooledLights[i].intensity = THREE.MathUtils.lerp(this.pooledLights[i].intensity, targetInt, blend);
      this.pooledLights[i].position.z = playerZ - 14 - i * 26;
    }

    // Move sky dome & skyline with player
    this.skyDome.position.set(0, 0, playerZ);
    this.skylineGroup.position.set(0, 0, playerZ);

    this._updateDust(dt);
  }

  reset() {
    const len = CONFIG.CHUNK_LENGTH;
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].position.z = -i * len;
      this.tunnelGroups[i].visible = false;
      this.bridgeRailGroups[i].visible = false;
    }
    this.activeZoneIndex = 0;
    this.skylineGroup.visible = true;
    this.skyDome.position.set(0, 0, 0);
    this.skylineGroup.position.set(0, 0, 0);
    this.skyMat.color.setHex(0xffffff);
    for (const p of this.dustPool) {
      p.active = false;
      p.sprite.visible = false;
    }
  }
}
