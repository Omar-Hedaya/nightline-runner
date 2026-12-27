import * as THREE from 'three';
import { CONFIG } from './config.js';

export class ObstacleManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;

    this.trains = [];
    this.ramps = [];
    this.barriers = [];
    this.gantries = [];
    this.coins = [];
    this.powerups = [];

    this.nextSpawnZ = -44;
    this.waveCount = 0;
    this.lastOncomingWave = -99;
    this.lastOncomingLane = -1;
    this.trainTemplate = null;
    this.trainHeight = 3.95;

    // Pooled SpotLight tracking the closest oncoming train (real reflections off wet rails at 60 FPS)
    this.trainSpotLight = new THREE.SpotLight(0xfff4d6, 0, 52, Math.PI / 6.5, 0.5, 1.3);
    this.scene.add(this.trainSpotLight);
    this.scene.add(this.trainSpotLight.target);

    this._initMaterials();
    this._initPools();
  }

  /**
   * Load the real 3D subway train model from ./assets/train.glb, strip any built-in
   * rail/ground/floor/grass meshes, auto-orient & scale to fit lane width cleanly at y = 0,
   * boost daytime PBR reflections, and clone into every pooled train slot.
   */
  async loadTrainModel(url = './assets/train.glb') {
    try {
      const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
        import('https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/GLTFLoader.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/DRACOLoader.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/libs/meshopt_decoder.module.js'),
      ]);

      const loader = new GLTFLoader();
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath(
        'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/libs/draco/gltf/'
      );
      loader.setDRACOLoader(dracoLoader);

      if (MeshoptDecoder) {
        if (MeshoptDecoder.ready) {
          await MeshoptDecoder.ready;
        }
        loader.setMeshoptDecoder(MeshoptDecoder);
      }

      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      const stripPattern = /(rail|ground|track|floor|plane|grass|sleeper|ballast)/i;
      const toRemove = [];

      // Strip built-in rail/ground meshes & enhance remaining train PBR materials
      model.traverse((child) => {
        if (!child.isMesh) return;
        const matNames = Array.isArray(child.material)
          ? child.material.map((m) => m?.name || '').join(' ')
          : child.material?.name || '';
        const combined = `${child.name || ''} ${matNames}`;
        if (stripPattern.test(combined)) {
          toRemove.push(child);
          return;
        }

        child.castShadow = true;
        child.receiveShadow = true;

        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (!mat) continue;
          if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
            const isGlass = /glass|window|blank/i.test(mat.name || '');
            const isWheel = /wheel|bogie|metal|steel/i.test(mat.name || '');
            if (isGlass) {
              mat.roughness = Math.min(mat.roughness ?? 0.2, 0.16);
              mat.metalness = Math.max(mat.metalness ?? 0.5, 0.72);
              mat.envMapIntensity = 1.7;
            } else if (isWheel) {
              mat.roughness = Math.min(mat.roughness ?? 0.45, 0.42);
              mat.metalness = Math.max(mat.metalness ?? 0.65, 0.78);
              mat.envMapIntensity = 1.2;
            } else {
              mat.roughness = Math.min(mat.roughness ?? 0.5, 0.42);
              mat.metalness = Math.max(mat.metalness ?? 0.35, 0.45);
              mat.envMapIntensity = 1.3;
            }
            mat.needsUpdate = true;
          }
        }
      });

      for (const obj of toRemove) {
        obj.removeFromParent();
      }

      // Compute bounds after removing built-in rails, orient longest axis along Z
      model.updateMatrixWorld(true);
      let box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.x > size.z) {
        model.rotation.y = Math.PI / 2;
        model.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(model);
        box.getSize(size);
      }

      // Auto-scale uniformly to fit our lane width cleanly (~2.62 units wide)
      const targetWidth = 2.62;
      if (size.x > 0.001) {
        const scale = targetWidth / size.x;
        model.scale.setScalar(scale);
        model.updateMatrixWorld(true);
      }

      // Center X/Z and place bottom of wheels precisely at y = 0
      const finalBox = new THREE.Box3().setFromObject(model);
      const finalSize = new THREE.Vector3();
      const finalCenter = new THREE.Vector3();
      finalBox.getSize(finalSize);
      finalBox.getCenter(finalCenter);

      model.position.x -= finalCenter.x;
      model.position.z -= finalCenter.z;
      model.position.y -= finalBox.min.y;

      const templateGroup = new THREE.Group();
      templateGroup.add(model);

      // Enhance 02___Default window glass BEFORE cloning so every train car receives it immediately
      templateGroup.traverse((child) => {
        if (!child.isMesh) return;
        const m = child.material;
        if (m && /02___default/i.test(m.name || '')) {
          m.color?.setHex(0x162b44);
          m.opacity = 0.55;
          m.transparent = true;
          m.roughness = 0.08;
          m.metalness = 0.88;
          m.envMapIntensity = 1.9;
          m.needsUpdate = true;
        }
      });

      this.trainTemplate = templateGroup;
      this.trainHeight = finalSize.y;

      // Sync ramp heights to match the real train.glb roof height
      for (const r of this.ramps) {
        r.height = finalSize.y;
        r.mesh.scale.y = finalSize.y / r.baseHeight;
      }

      // Replace procedural train car bodies in the pool with clones of train.glb
      for (const t of this.trains) {
        const clone = templateGroup.clone(true);
        // Hide existing procedural car meshes while preserving dynamic headlight/taillight sprites
        for (const child of t.mesh.children) {
          if (child === t.headlightGroup || child === t.tailGroup) {
            child.visible = true;
          } else {
            child.visible = false;
          }
        }
        t.mesh.add(clone);
        t.width = finalSize.x;
        t.height = finalSize.y;
        t.length = finalSize.z;

        // Re-align front headlight & rear taillight positions to the real train's nose/tail
        const halfZ = finalSize.z / 2;
        const oldFrontZ = t.originalLength / 2 + 0.02;
        if (t.headlightGroup) {
          t.headlightGroup.position.z = halfZ - oldFrontZ;
        }
        if (t.tailGroup) {
          t.tailGroup.position.z = -(halfZ - oldFrontZ);
        }
      }

      console.info(
        `[NIGHTLINE] train.glb loaded: ${finalSize.x.toFixed(2)}w x ${finalSize.y.toFixed(2)}h x ${finalSize.z.toFixed(2)}l (removed ${toRemove.length} rail/ground meshes)`
      );
      dracoLoader.dispose();
      return true;
    } catch (err) {
      console.error('train.glb failed to load:', err);
      return false;
    }
  }

  _initMaterials() {
    this.matCommuter = new THREE.MeshStandardMaterial({
      map: this.textures.commuterSide.map,
      roughnessMap: this.textures.commuterSide.roughnessMap,
      bumpMap: this.textures.commuterSide.bumpMap,
      bumpScale: 0.04,
      roughness: 0.4,
      metalness: 0.62,
      envMapIntensity: 1.25,
    });

    this.matFreightRust = new THREE.MeshStandardMaterial({
      map: this.textures.freightRust.map,
      roughnessMap: this.textures.freightRust.roughnessMap,
      bumpMap: this.textures.freightRust.bumpMap,
      bumpScale: 0.05,
      roughness: 0.6,
      metalness: 0.48,
      envMapIntensity: 1.0,
    });

    this.matFreightTeal = new THREE.MeshStandardMaterial({
      map: this.textures.freightTeal.map,
      roughnessMap: this.textures.freightTeal.roughnessMap,
      bumpMap: this.textures.freightTeal.bumpMap,
      bumpScale: 0.05,
      roughness: 0.54,
      metalness: 0.52,
      envMapIntensity: 1.1,
    });

    this.matTrainRoof = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.58,
      metalness: 0.55,
    });

    this.matBogie = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.68,
      metalness: 0.72,
    });

    // Dark sky-reflective glass (windshield & passenger windows — reflects PMREM daytime sky!)
    this.matReflectiveGlass = new THREE.MeshStandardMaterial({
      color: 0x0c192c,
      roughness: 0.08,
      metalness: 0.92,
      envMapIntensity: 1.9,
    });

    this.matChrome = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.16,
      metalness: 0.96,
      envMapIntensity: 1.6,
    });

    this.matDoorPanel = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.36,
      metalness: 0.72,
    });

    this.matHeadlightLens = new THREE.MeshBasicMaterial({ color: 0xfffce8 });
    this.matTaillight = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    this.matBeam = new THREE.MeshBasicMaterial({
      color: 0xfff0c2,
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.matLensFlare = new THREE.SpriteMaterial({
      map: this.textures.headlightFlare,
      color: 0xfff6dc,
      transparent: true,
      opacity: 0.95,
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
      roughness: 0.48,
      metalness: 0.18,
    });

    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.38,
      metalness: 0.82,
    });

    this.matBeacon = new THREE.MeshBasicMaterial({ color: 0xffa726 });

    this.matGantrySign = new THREE.MeshStandardMaterial({
      map: this.textures.gantrySign,
      roughness: 0.34,
      metalness: 0.12,
    });

    this.matCoin = new THREE.MeshStandardMaterial({
      map: this.textures.coin,
      color: 0xffcf40,
      emissive: 0x6b4500,
      emissiveIntensity: 0.25,
      roughness: 0.14,
      metalness: 0.95,
      envMapIntensity: 1.7,
    });

    this.matMagnet = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.18,
      metalness: 0.75,
      envMapIntensity: 1.5,
    });

    this.matShield = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.75,
      roughness: 0.18,
      metalness: 0.75,
      envMapIntensity: 1.5,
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
      bodyMat,
      bodyMat,
      this.matTrainRoof,
      this.matBogie,
      bodyMat,
      this.matTrainRoof,
    ]);
    body.position.y = height / 2 + 0.62;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Metallic roof cap & AC units
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.22, length - 0.25), this.matTrainRoof);
    roofCap.position.y = height + 0.68;
    group.add(roofCap);

    const acGeo = new THREE.BoxGeometry(1.45, 0.34, 2.3);
    for (let z = -length * 0.3; z <= length * 0.31; z += length * 0.3) {
      const ac = new THREE.Mesh(acGeo, this.matSteel);
      ac.position.set(0, height + 0.92, z);
      group.add(ac);
    }

    // Metallic side trim rails & reflective glass windows (for commuter trains)
    const sideWinGeo = new THREE.BoxGeometry(0.05, 0.92, 1.85);
    const frameGeo = new THREE.BoxGeometry(0.03, 1.04, 1.98);
    const doorGeo = new THREE.BoxGeometry(0.04, 2.15, 1.35);

    if (styleIdx === 0) {
      for (const side of [-1, 1]) {
        const sx = side * (width / 2 + 0.01);
        // Horizontal chrome drip rail
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, length - 0.4), this.matChrome);
        trim.position.set(sx, 3.68, 0);
        group.add(trim);

        for (let z = -length / 2 + 2.2; z < length / 2 - 1.8; z += 2.75) {
          if (Math.abs(z) < 1.5 || Math.abs(Math.abs(z) - length * 0.32) < 1.2) {
            // Sliding metallic door with dark glass inset
            const door = new THREE.Mesh(doorGeo, this.matDoorPanel);
            door.position.set(sx, 2.0, z);
            group.add(door);
            const dw = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.72), this.matReflectiveGlass);
            dw.position.set(sx + side * 0.01, 2.55, z);
            group.add(dw);
          } else {
            const frame = new THREE.Mesh(frameGeo, this.matBogie);
            frame.position.set(sx, 2.65, z);
            group.add(frame);
            const win = new THREE.Mesh(sideWinGeo, this.matReflectiveGlass);
            win.position.set(sx + side * 0.01, 2.65, z);
            group.add(win);
          }
        }
      }
    }

    // Undercarriage bogies
    const bogieGeo = new THREE.BoxGeometry(2.1, 0.56, 2.6);
    for (const bz of [-length * 0.33, length * 0.33]) {
      const bogie = new THREE.Mesh(bogieGeo, this.matBogie);
      bogie.position.set(0, 0.35, bz);
      group.add(bogie);
    }

    // Front cab face (+Z facing approaching runner)
    const frontZ = length / 2 + 0.02;
    const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 1.18, 0.08), this.matBogie);
    wsFrame.position.set(0, 2.82, frontZ);
    group.add(wsFrame);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(width - 0.38, 1.04, 0.1), this.matReflectiveGlass);
    windshield.position.set(0, 2.82, frontZ + 0.01);
    group.add(windshield);

    // Metallic windshield divider & destination display bar
    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.06, 0.12), this.matChrome);
    divider.position.set(0, 2.82, frontZ + 0.015);
    group.add(divider);

    const dest = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.06), this.matBeacon);
    dest.position.set(0, 3.58, frontZ + 0.01);
    group.add(dest);

    // Circular glass headlight housings + bright radial lens flare sprites + subtle cone beams
    const headlightGroup = new THREE.Group();
    const housingGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.14, 16);
    housingGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.2, 16);
    const beamGeo = new THREE.ConeGeometry(1.8, 14, 14, 1, true);
    beamGeo.rotateX(-Math.PI / 2);

    const flares = [];
    for (const hx of [-0.78, 0.78]) {
      const bezel = new THREE.Mesh(housingGeo, this.matChrome);
      bezel.position.set(hx, 1.38, frontZ + 0.04);
      headlightGroup.add(bezel);

      const lens = new THREE.Mesh(lensGeo, this.matHeadlightLens);
      lens.position.set(hx, 1.38, frontZ + 0.12);
      headlightGroup.add(lens);

      const flare = new THREE.Sprite(this.matLensFlare);
      flare.position.set(hx, 1.38, frontZ + 0.18);
      flare.scale.set(2.9, 1.65, 1);
      headlightGroup.add(flare);
      flares.push(flare);

      const beam = new THREE.Mesh(beamGeo, this.matBeam);
      beam.position.set(hx, 1.24, frontZ + 7.0);
      headlightGroup.add(beam);
    }
    group.add(headlightGroup);

    // Rear red circular taillights (-Z side)
    const tailGroup = new THREE.Group();
    const tlGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.1, 14);
    tlGeo.rotateX(Math.PI / 2);
    for (const tx of [-0.78, 0.78]) {
      const bezel = new THREE.Mesh(tlGeo, this.matBogie);
      bezel.position.set(tx, 1.38, -frontZ - 0.02);
      tailGroup.add(bezel);
      const tl = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), this.matTaillight);
      tl.rotation.y = Math.PI;
      tl.position.set(tx, 1.38, -frontZ - 0.08);
      tailGroup.add(tl);
      const tg = new THREE.Sprite(this.matRedGlow);
      tg.position.set(tx, 1.38, -frontZ - 0.14);
      tg.scale.set(1.8, 1.8, 1);
      tailGroup.add(tg);
    }
    group.add(tailGroup);

    // Front hazard bumper / cowcatcher
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.36, 0.24), this.matHazard);
    bumper.position.set(0, 0.85, frontZ + 0.08);
    group.add(bumper);

    group.visible = false;
    this.scene.add(group);
    return {
      type: 'train',
      mesh: group,
      headlightGroup,
      tailGroup,
      flares,
      length,
      originalLength: length,
      width,
      height: height + 0.7,
      lane: 1,
      active: false,
      moving: false,
      speed: 0,
      hornPlayed: false,
      nearMissAwarded: false,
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
    const colGeo = new THREE.BoxGeometry(0.22, 2.75, 0.22);
    for (const cx of [-1.3, 1.3]) {
      const col = new THREE.Mesh(colGeo, this.matSteel);
      col.position.set(cx, 1.375, 0);
      col.castShadow = true;
      group.add(col);
    }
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
      kind === 'magnet' ? new THREE.TorusGeometry(0.34, 0.1, 12, 20) : new THREE.OctahedronGeometry(0.38, 0),
      coreMat
    );
    group.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.54, 0.04, 8, 24),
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

  _buildRampMesh() {
    const group = new THREE.Group();
    const width = 2.52;
    const length = 8.4;
    const baseHeight = this.trainHeight || 3.95;

    // Right-triangle wedge extruded along X so slope rises cleanly from front (+Z/2, y=0) to back (-Z/2, y=baseHeight)
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0); // back-bottom (under train nose)
    shape.lineTo(length / 2, 0); // front-bottom (player entry edge)
    shape.lineTo(-length / 2, baseHeight); // back-top (flush with train roof!)
    shape.closePath();

    const rampGeo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
    });
    // Align X width centered and orient slope along -Z
    rampGeo.translate(0, 0, -width / 2);
    rampGeo.rotateY(-Math.PI / 2);

    const deck = new THREE.Mesh(rampGeo, this.matSteel);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Yellow hazard edge stripes running up both sides of the ramp
    const slopeLen = Math.hypot(length, baseHeight);
    const slopeAngle = Math.atan2(baseHeight, length);
    const railGeo = new THREE.BoxGeometry(0.18, 0.22, slopeLen);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(railGeo, this.matHazard);
      curb.position.set(side * (width / 2 - 0.08), baseHeight / 2 + 0.06, 0);
      curb.rotation.x = slopeAngle;
      group.add(curb);
    }

    group.visible = false;
    this.scene.add(group);
    return {
      type: 'ramp',
      mesh: group,
      lane: 1,
      width,
      length,
      baseHeight,
      height: baseHeight,
      active: false,
    };
  }

  _initPools() {
    for (let i = 0; i < 10; i++) {
      this.trains.push(this._buildTrainMesh(i % 2 === 0 ? 15 : 19, i % 3));
    }
    for (let i = 0; i < 6; i++) {
      this.ramps.push(this._buildRampMesh());
    }
    for (let i = 0; i < 8; i++) {
      this.barriers.push(this._buildBarrierMesh());
    }
    for (let i = 0; i < 6; i++) {
      this.gantries.push(this._buildGantryMesh());
    }
    for (let i = 0; i < 96; i++) {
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

  /**
   * Ensure placing a train in `lane` around `z` leaves at least 1 clear safe lane
   * across every ~18-unit Z slice so impossible 3-lane walls can never form.
   */
  _isLaneSafeForTrain(lane, z, moving, length = 16) {
    const halfSpan = Math.max(9, length * 0.5 + 4);
    const zMin = z - halfSpan;
    const zMax = z + halfSpan;

    // Count other lanes already occupied inside this Z window
    const occupied = new Set();
    for (const t of this.trains) {
      if (!t.active) continue;
      if (t.lane === lane) {
        // Avoid overlapping same-lane trains
        const tHalf = t.length * 0.5 + 8;
        if (Math.abs(t.mesh.position.z - z) < tHalf + halfSpan) return false;
        continue;
      }
      const tMin = t.mesh.position.z - t.length * 0.5 - 6;
      const tMax = t.mesh.position.z + t.length * 0.5 + 6;
      if (tMax >= zMin && tMin <= zMax) {
        occupied.add(t.lane);
      }
    }
    if (occupied.size >= 2) return false;

    // Safe spacing rule: avoid consecutive oncoming waves coinciding at the player
    if (moving && this.waveCount - this.lastOncomingWave <= 1 && this.lastOncomingLane !== lane) {
      return false;
    }
    return true;
  }

  _attachRampForTrain(train) {
    const ramp = this._acquire(this.ramps);
    if (!ramp) return null;
    ramp.active = true;
    ramp.lane = train.lane;
    ramp.height = train.height;
    ramp.mesh.scale.y = train.height / ramp.baseHeight;
    // Place ramp front-edge flush against the train's front nose (+Z face)
    const trainFrontZ = train.mesh.position.z + train.length / 2;
    ramp.mesh.position.set(train.mesh.position.x, 0, trainFrontZ + ramp.length / 2 - 0.05);
    ramp.mesh.visible = true;

    // Reward line of coins running along the train roof!
    const roofY = train.height + 0.95;
    this._spawnCoinLine(train.lane, trainFrontZ - 1.5, 5, 2.7, roofY, false);
    return ramp;
  }

  _spawnWave(z, distance) {
    this.waveCount++;
    const difficulty = Math.min(1, distance / 900);
    const lanes = [0, 1, 2];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    const safeLane = lanes[0];
    const occA = lanes[1];
    const occB = lanes[2];

    const roll = Math.random();

    if (roll < 0.42) {
      // Double train wave with at least 1 guaranteed clear lane + optional climbable ramp
      let placedRamp = false;
      for (const lane of [occA, occB]) {
        const wantMoving = Math.random() < 0.24 + difficulty * 0.38;
        const oncoming = wantMoving && this._isLaneSafeForTrain(lane, z - 24, true, 16);
        const spawnZ = z - (oncoming ? 24 : 0);

        if (!this._isLaneSafeForTrain(lane, spawnZ, oncoming, 16)) continue;

        const train = this._acquire(this.trains);
        if (!train) continue;
        train.active = true;
        train.lane = lane;
        train.hornPlayed = false;
        train.nearMissAwarded = false;
        train.moving = oncoming;
        train.speed = oncoming ? 10 + difficulty * 9 : 0;
        train.headlightGroup.visible = true;
        train.mesh.position.set(CONFIG.LANE_POSITIONS[lane], 0, spawnZ);
        train.mesh.visible = true;

        if (oncoming) {
          this.lastOncomingWave = this.waveCount;
          this.lastOncomingLane = lane;
        } else if (!placedRamp && Math.random() < 0.58) {
          this._attachRampForTrain(train);
          placedRamp = true;
        }
      }
      this._spawnCoinLine(safeLane, z + 3, 5, 2.8, 1.0, false);
    } else if (roll < 0.68) {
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

      if (Math.random() < 0.42) {
        this._spawnPowerup(safeLane, z - 4);
      } else {
        this._spawnCoinLine(safeLane, z + 2, 4, 2.6, 1.0, false);
      }
    } else if (roll < 0.88) {
      const oncoming = this._isLaneSafeForTrain(occA, z - 22, true, 16);
      const spawnZ = z - (oncoming ? 22 : 0);
      if (this._isLaneSafeForTrain(occA, spawnZ, oncoming, 16)) {
        const train = this._acquire(this.trains);
        if (train) {
          train.active = true;
          train.lane = occA;
          train.hornPlayed = false;
          train.nearMissAwarded = false;
          train.moving = oncoming;
          train.speed = oncoming ? 13 + difficulty * 11 : 0;
          train.headlightGroup.visible = true;
          train.mesh.position.set(CONFIG.LANE_POSITIONS[occA], 0, spawnZ);
          train.mesh.visible = true;
          if (oncoming) {
            this.lastOncomingWave = this.waveCount;
            this.lastOncomingLane = occA;
          } else {
            this._attachRampForTrain(train);
          }
        }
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
      if (this.waveCount % 3 === 0) {
        this._spawnPowerup(occB, z - 2);
      } else {
        this._spawnCoinLine(occB, z + 3, 5, 2.6, 1.0, false);
      }
    }
  }

  /**
   * Compute dynamic ground height beneath (x, z) for ramp climbing & train-top running.
   */
  getGroundHeight(x, z, playerY) {
    // 1. Check ramps first (linearly interpolate from y = 0 at front edge up to train.height)
    for (const r of this.ramps) {
      if (!r.active) continue;
      const p = r.mesh.position;
      if (Math.abs(x - p.x) <= r.width * 0.58) {
        const frontZ = p.z + r.length / 2;
        const backZ = p.z - r.length / 2;
        if (z <= frontZ + 0.2 && z >= backZ - 0.35) {
          const t = THREE.MathUtils.clamp((frontZ - z) / r.length, 0, 1);
          return { groundY: t * r.height, onRoof: false, onRamp: true };
        }
      }
    }

    // 2. Check parked or oncoming train roofs when runner is above the roof lip
    for (const t of this.trains) {
      if (!t.active) continue;
      const p = t.mesh.position;
      if (
        Math.abs(x - p.x) <= t.width * 0.54 &&
        z <= p.z + t.length * 0.5 + 0.35 &&
        z >= p.z - t.length * 0.5 - 0.35 &&
        playerY >= t.height - 0.55
      ) {
        return { groundY: t.height, onRoof: true, onRamp: false };
      }
    }

    return { groundY: 0, onRoof: false, onRamp: false };
  }

  update(dt, playerZ, playerPos, distance, magnetActive, inTunnel, onTrainHorn, onNearMiss) {
    const spawnHorizon = playerZ - 145;
    while (this.nextSpawnZ > spawnHorizon) {
      this._spawnWave(this.nextSpawnZ, distance);
      const spacing = Math.max(25, 34 - distance * 0.008);
      this.nextSpawnZ -= spacing;
    }

    const now = performance.now() * 0.001;
    const warningLanes = [false, false, false];
    let nearestTrain = null;
    let nearestDist = Infinity;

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
        if (distAhead > 0 && distAhead < nearestDist) {
          nearestDist = distAhead;
          nearestTrain = t;
        }
      }

      // Boost headlight flare inside tunnels
      const flareScale = inTunnel ? 3.9 : 2.6;
      for (const fl of t.flares) {
        fl.scale.set(flareScale, flareScale * 0.56, 1);
      }

      const hw = t.width * 0.45;
      const hl = t.length * 0.48;
      const p = t.mesh.position;
      t.box.min.set(p.x - hw, 0.2, p.z - hl);
      t.box.max.set(p.x + hw, t.height - 0.1, p.z + hl);

      // Near-Miss Bonus: passing tightly beside an oncoming train's front nose
      if (t.moving && !t.nearMissAwarded) {
        const frontZ = p.z + t.length / 2;
        const dz = frontZ - playerZ;
        const dx = Math.abs(playerPos.x - p.x);
        if (dz > -0.8 && dz < 2.2 && dx > 1.4 && dx <= CONFIG.NEAR_MISS_LATERAL_MAX) {
          t.nearMissAwarded = true;
          if (onNearMiss) onNearMiss();
        }
      }

      if (p.z - t.length / 2 > playerZ + 18) {
        t.active = false;
        t.mesh.visible = false;
      }
    }

    // Recycle ramps behind camera
    for (const r of this.ramps) {
      if (!r.active) continue;
      if (r.mesh.position.z - r.length / 2 > playerZ + 16) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    // Track pooled SpotLight onto nearest oncoming train for real wet-rail headlight reflections
    if (nearestTrain) {
      const p = nearestTrain.mesh.position;
      const frontZ = p.z + nearestTrain.length / 2 + 0.3;
      this.trainSpotLight.position.set(p.x, 1.5, frontZ);
      this.trainSpotLight.target.position.set(p.x, 0, frontZ + 18);
      this.trainSpotLight.intensity = inTunnel ? 85 : 32;
    } else {
      this.trainSpotLight.intensity = 0;
    }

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

    for (const g of this.gantries) {
      if (!g.active) continue;
      const p = g.mesh.position;
      g.box.min.set(p.x - 1.25, 1.22, p.z - 0.28);
      g.box.max.set(p.x + 1.25, 2.75, p.z + 0.28);
      if (p.z > playerZ + 14) {
        g.active = false;
        g.mesh.visible = false;
      }
    }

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
          const pull = Math.min(1, dt * 16);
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
      if (dx * dx + dy * dy + dz * dz < 1.38 * 1.38) {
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
      if (dx * dx + dy * dy + dz * dz < 1.55 * 1.55) {
        pu.active = false;
        pu.mesh.visible = false;
        onPowerup(pu.kind);
      }
    }
  }

  checkCollisions(playerBox, playerY = 0, onRamp = false) {
    for (const t of this.trains) {
      if (!t.active) continue;
      // Roof collision rule: safely ignore collisions when standing on top or climbing a ramp
      if (onRamp || playerY >= t.height - 0.45) continue;
      if (playerBox.intersectsBox(t.box)) {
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
    for (const pool of [this.trains, this.ramps, this.barriers, this.gantries, this.coins, this.powerups]) {
      for (const item of pool) {
        item.active = false;
        item.mesh.visible = false;
      }
    }
    this.trainSpotLight.intensity = 0;
    this.nextSpawnZ = -44;
    this.waveCount = 0;
    this.lastOncomingWave = -99;
    this.lastOncomingLane = -1;
  }
}
