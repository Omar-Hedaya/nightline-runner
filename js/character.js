import * as THREE from 'three';
import { CONFIG } from './config.js';

export class RunnerCharacter {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    // Optional external GLTF/GLB model support (loaded lazily via dynamic import)
    this.gltfPivot = new THREE.Group();
    this.body.add(this.gltfPivot);
    this.gltfModel = null;
    this.gltfMixer = null;
    this.gltfAction = null;
    this.actions = {}; // { run, slide, jump, stumble, death }
    this.currentAnimState = 'run';
    this.oneShotReturnTimer = 0;
    this.gltfBoneMap = new Map();
    this.gltfRestHipsPos = new THREE.Vector3(0, 1, 0);
    this.gltfFootstepTimer = 0;

    // Articulated human fallback joints (shown while GLB loads or if GLB fails)
    this.humanGroup = new THREE.Group();
    this.body.add(this.humanGroup);

    this.hip = new THREE.Group();
    this.torso = new THREE.Group();
    this.head = new THREE.Group();
    this.leftArm = new THREE.Group();
    this.rightArm = new THREE.Group();
    this.leftForearm = new THREE.Group();
    this.rightForearm = new THREE.Group();
    this.leftLeg = new THREE.Group();
    this.rightLeg = new THREE.Group();
    this.leftShin = new THREE.Group();
    this.rightShin = new THREE.Group();

    this.shieldMesh = null;
    this.runPhase = 0;
    this.rollAngle = 0;
    this.lastStepSign = 1;
    this.bankAngle = 0;
    this.crashed = false;
    this.crashTimer = 0;

    this._buildSmoothHuman();
    this._buildBlobShadow();
    this.scene.add(this.root);
  }

  _buildBlobShadow() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(10, 14, 22, 0.62)');
    g.addColorStop(0.55, 'rgba(10, 14, 22, 0.3)');
    g.addColorStop(1, 'rgba(10, 14, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const geo = new THREE.PlaneGeometry(1.18, 1.18);
    geo.rotateX(-Math.PI / 2);
    this.blobShadow = new THREE.Mesh(geo, mat);
    this.blobShadow.position.set(0, 0.02, 0);
    this.blobShadow.renderOrder = 2;
    this.scene.add(this.blobShadow);
  }

  updateBlobShadow(x, z, playerY, groundY = 0) {
    if (!this.blobShadow) return;
    const heightAbove = Math.max(0, playerY - groundY);
    const scale = THREE.MathUtils.clamp(1 - heightAbove * 0.14, 0.42, 1.0);
    const opacity = THREE.MathUtils.clamp(0.68 - heightAbove * 0.11, 0.14, 0.68);
    this.blobShadow.position.set(x, groundY + 0.02, z);
    this.blobShadow.scale.set(scale, 1, scale);
    this.blobShadow.material.opacity = opacity;
  }

  _normalizeBoneName(name) {
    return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /**
   * Retarget a Mixamo FBX AnimationClip (without skin) onto the loaded GLB skeleton.
   * Normalizes bone names (mixamorigHips / mixamorig:Hips -> mixamorig_Hips),
   * drops scale tracks so cm-vs-m rigs never explode, and keeps Hips X/Z rooted
   * while scaling vertical Y delta cleanly to match the GLB's rest hip height.
   */
  _retargetMixamoClip(clip, clipName) {
    if (!clip || !this.gltfBoneMap.size) return null;
    const retargetedTracks = [];
    const restHipsY = Math.max(0.01, this.gltfRestHipsPos.y);

    for (const track of clip.tracks) {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx === -1) continue;
      const rawNode = track.name.slice(0, dotIdx);
      const prop = track.name.slice(dotIdx + 1);

      // Skip scale tracks to prevent cm/m mismatch distortion
      if (prop === 'scale') continue;

      const norm = this._normalizeBoneName(rawNode);
      const targetBoneName = this.gltfBoneMap.get(norm);
      if (!targetBoneName) continue;

      const isHips = norm.endsWith('hips');

      if (prop === 'quaternion') {
        retargetedTracks.push(
          new THREE.QuaternionKeyframeTrack(
            `${targetBoneName}.quaternion`,
            track.times.slice(),
            track.values.slice()
          )
        );
      } else if (prop === 'position' && isHips) {
        // Keep X/Z centered on the runner so root motion never drifts off-lane.
        // Scale Y delta relative to the GLB's rest hip height so slide/fall stay grounded.
        const values = new Float32Array(track.values.length);
        const fbxRestY = Math.abs(track.values[1]) > 0.001 ? Math.abs(track.values[1]) : 1;
        const yScale = restHipsY / fbxRestY;
        const keepY = clipName === 'slide' || clipName === 'death';

        for (let i = 0; i < track.values.length; i += 3) {
          values[i] = this.gltfRestHipsPos.x;
          values[i + 1] = keepY
            ? Math.max(0.08 * restHipsY, track.values[i + 1] * yScale)
            : this.gltfRestHipsPos.y;
          values[i + 2] = this.gltfRestHipsPos.z;
        }
        retargetedTracks.push(
          new THREE.VectorKeyframeTrack(
            `${targetBoneName}.position`,
            track.times.slice(),
            values
          )
        );
      }
    }

    if (!retargetedTracks.length) return null;
    return new THREE.AnimationClip(clipName, clip.duration, retargetedTracks);
  }

  /**
   * Load the real rigged human GLB runner model via GLTFLoader
   * with DRACOLoader and MeshoptDecoder configured via CDN,
   * then load & retarget the 4 Mixamo FBX animation clips.
   */
  async loadExternalModel(url = './assets/runner-compressed.glb', onAssetDone = null) {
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

      // Enable shadows, prevent culling glitches, and map skeleton bone names
      this.gltfBoneMap.clear();
      model.traverse((child) => {
        if (child.name) {
          this.gltfBoneMap.set(this._normalizeBoneName(child.name), child.name);
        }
        if (child.isBone && /hips$/i.test(child.name)) {
          this.gltfRestHipsPos.copy(child.position);
        }
        if (child.isMesh || child.isSkinnedMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          child.frustumCulled = false;
          if (child.material && child.material.isMeshStandardMaterial) {
            child.material.envMapIntensity = 1.0;
          }
        }
      });

      // Orient facing away from the camera along the running direction (-Z)
      model.rotation.y = Math.PI;
      model.updateMatrixWorld(true);

      // Compute raw bounds to auto-scale to ~1.8 units tall
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const targetHeight = 1.8;
      if (rawSize.y > 0.001) {
        const scale = targetHeight / rawSize.y;
        model.scale.setScalar(scale);
      }
      model.updateMatrixWorld(true);

      // Center horizontally and align feet precisely on y = 0
      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      model.position.x -= scaledCenter.x;
      model.position.z -= scaledCenter.z;
      model.position.y -= scaledBox.min.y;

      this.gltfPivot.add(model);
      this.gltfModel = model;
      this.humanGroup.visible = false;

      // Setup AnimationMixer with embedded Running clip
      this.gltfMixer = new THREE.AnimationMixer(model);
      if (gltf.animations && gltf.animations.length > 0) {
        const runClip =
          gltf.animations.find((c) => /run/i.test(c.name)) || gltf.animations[0];
        const runAction = this.gltfMixer.clipAction(runClip);
        runAction.setLoop(THREE.LoopRepeat, Infinity);
        runAction.play();
        this.actions.run = runAction;
        this.gltfAction = runAction;
        this.currentAnimState = 'run';
      }

      dracoLoader.dispose();
      onAssetDone?.('runner');

      // Load & retarget all 4 Mixamo FBX animation clips in the background
      await this._loadFbxAnimations(onAssetDone);
      return true;
    } catch (err) {
      console.warn('GLB runner unavailable, keeping procedural fallback:', err);
      onAssetDone?.('runner');
      onAssetDone?.('slide');
      onAssetDone?.('jump');
      onAssetDone?.('stumble');
      onAssetDone?.('death');
      return false;
    }
  }

  async _loadFbxAnimations(onAssetDone = null) {
    const defs = [
      { state: 'slide', url: './assets/slide.fbx', clamp: false, targetDur: CONFIG.SLIDE_DURATION },
      { state: 'jump', url: './assets/jump.fbx', clamp: true, targetDur: CONFIG.JUMP_AIR_TIME },
      { state: 'stumble', url: './assets/hit-on-side-body.fbx', clamp: false, targetDur: null },
      { state: 'death', url: './assets/falling-back-death.fbx', clamp: true, targetDur: null },
    ];
    try {
      const { FBXLoader } = await import(
        'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/FBXLoader.js'
      );
      const fbxLoader = new FBXLoader();

      await Promise.all(
        defs.map(async ({ state, url, clamp, targetDur }) => {
          try {
            const fbx = await fbxLoader.loadAsync(url);
            if (fbx.animations && fbx.animations.length) {
              const retargeted = this._retargetMixamoClip(fbx.animations[0], state);
              if (retargeted && this.gltfMixer) {
                const action = this.gltfMixer.clipAction(retargeted);
                action.setLoop(THREE.LoopOnce, 1);
                action.clampWhenFinished = clamp;
                // Dynamically scale slide.fbx (~0.68s) and jump.fbx (~0.8s) to match gameplay durations
                if (targetDur && retargeted.duration > 0.05) {
                  action.timeScale = THREE.MathUtils.clamp(retargeted.duration / targetDur, 0.55, 3.2);
                }
                this.actions[state] = action;
              }
            }
          } catch (err) {
            console.warn(`Failed to load ${url}:`, err);
          } finally {
            onAssetDone?.(state);
          }
        })
      );
    } catch (err) {
      console.warn('FBXLoader unavailable:', err);
      for (const { state } of defs) onAssetDone?.(state);
    }
  }

  playAnimState(nextState, fadeDuration = 0.14) {
    if (!this.gltfMixer || !this.actions[nextState]) return;
    if (this.currentAnimState === nextState && nextState === 'run') return;

    const prevAction = this.actions[this.currentAnimState];
    const nextAction = this.actions[nextState];

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);

    if (nextState === 'run') {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      nextAction.setLoop(THREE.LoopOnce, 1);
      const rawDur = nextAction.getClip().duration;
      if (nextState === 'slide') {
        nextAction.timeScale = THREE.MathUtils.clamp(rawDur / CONFIG.SLIDE_DURATION, 0.55, 3.2);
        this.oneShotReturnTimer = CONFIG.SLIDE_DURATION;
      } else if (nextState === 'jump') {
        nextAction.timeScale = THREE.MathUtils.clamp(rawDur / CONFIG.JUMP_AIR_TIME, 0.55, 3.2);
        this.oneShotReturnTimer = 0;
      } else if (nextState === 'stumble') {
        nextAction.timeScale = 1.15;
        this.oneShotReturnTimer = Math.max(0.35, rawDur * 0.65);
      } else {
        nextAction.timeScale = 1.0;
        this.oneShotReturnTimer = 0;
      }
    }

    if (prevAction && prevAction !== nextAction) {
      nextAction.play();
      prevAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      nextAction.play();
    }

    this.currentAnimState = nextState;
  }

  _buildSmoothHuman() {
    // Realistic PBR fabric, skin, hair, and sneaker materials
    const matHoodie = new THREE.MeshStandardMaterial({
      color: 0xc2410c, // crisp athletic burnt-orange hoodie pops vividly against daytime blue sky
      roughness: 0.82,
      metalness: 0.04,
    });
    const matHoodieTrim = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.08,
    });
    const matJeans = new THREE.MeshStandardMaterial({
      color: 0x26384d, // dark indigo denim
      roughness: 0.88,
      metalness: 0.02,
    });
    const matSkin = new THREE.MeshStandardMaterial({
      color: 0xd9a07d,
      roughness: 0.56,
      metalness: 0.02,
    });
    const matHair = new THREE.MeshStandardMaterial({
      color: 0x261c15,
      roughness: 0.68,
      metalness: 0.08,
    });
    const matShoeUpper = new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.58,
      metalness: 0.06,
    });
    const matShoeSole = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.48,
      metalness: 0.05,
    });
    const matPack = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.66,
      metalness: 0.14,
    });
    const matZip = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.25,
      metalness: 0.85,
    });

    // Pelvis / Hip joint (anatomical center of mass)
    this.hip.position.set(0, 0.94, 0);
    this.humanGroup.add(this.hip);

    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.12, 6, 12), matJeans);
    pelvis.rotation.z = Math.PI / 2;
    pelvis.position.y = 0.01;
    pelvis.scale.set(0.82, 1.0, 0.78);
    pelvis.castShadow = true;
    this.hip.add(pelvis);

    // Waist & Upper Torso
    this.torso.position.set(0, 0.06, 0);
    this.hip.add(this.torso);

    const lowerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.148, 0.26, 14), matHoodie);
    lowerTorso.position.y = 0.15;
    lowerTorso.scale.set(1.06, 1, 0.72);
    lowerTorso.castShadow = true;
    this.torso.add(lowerTorso);

    const upperChest = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.17, 8, 16), matHoodie);
    upperChest.position.y = 0.37;
    upperChest.scale.set(1.16, 1.0, 0.72);
    upperChest.castShadow = true;
    this.torso.add(upperChest);

    // Hood collar folded neatly around upper back
    const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.048, 10, 18), matHoodieTrim);
    hoodCollar.rotation.x = Math.PI / 2 - 0.28;
    hoodCollar.position.set(0, 0.54, 0.05);
    hoodCollar.castShadow = true;
    this.torso.add(hoodCollar);

    // Compact sleek runner backpack (facing camera along +Z)
    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.18, 6, 12), matPack);
    pack.scale.set(1.05, 1.0, 0.52);
    pack.position.set(0, 0.34, 0.17);
    pack.castShadow = true;
    this.torso.add(pack);

    const packZip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.018, 0.02), matZip);
    packZip.position.set(0, 0.42, 0.23);
    this.torso.add(packZip);

    // Neck & Smooth Head
    this.head.position.set(0, 0.56, 0);
    this.torso.add(this.head);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.11, 12), matSkin);
    neck.position.y = 0.04;
    neck.castShadow = true;
    this.head.add(neck);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 16), matSkin);
    skull.scale.set(0.92, 1.06, 0.98);
    skull.position.y = 0.18;
    skull.castShadow = true;
    this.head.add(skull);

    // Athletic sculpted hair cap
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.129, 18, 14), matHair);
    hairCrown.scale.set(0.96, 0.9, 1.04);
    hairCrown.position.set(0, 0.215, 0.022);
    hairCrown.castShadow = true;
    this.head.add(hairCrown);

    // Ears
    const earGeo = new THREE.SphereGeometry(0.026, 8, 8);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, matSkin);
      ear.position.set(side * 0.114, 0.17, 0.01);
      ear.scale.set(0.55, 1.0, 0.8);
      this.head.add(ear);
    }

    // Shoulders & Smooth Articulated Arms
    this.leftArm.position.set(-0.245, 0.46, 0);
    this.rightArm.position.set(0.245, 0.46, 0);
    this.torso.add(this.leftArm, this.rightArm);

    const buildArm = (armGroup, forearmGroup) => {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), matHoodie);
      shoulder.castShadow = true;
      armGroup.add(shoulder);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.19, 6, 12), matHoodie);
      upper.position.y = -0.14;
      upper.castShadow = true;
      armGroup.add(upper);

      forearmGroup.position.set(0, -0.27, 0);
      armGroup.add(forearmGroup);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), matHoodieTrim);
      forearmGroup.add(elbow);

      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.17, 6, 12), matHoodieTrim);
      lower.position.y = -0.12;
      lower.castShadow = true;
      forearmGroup.add(lower);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 10), matSkin);
      hand.scale.set(0.85, 1.1, 0.72);
      hand.position.y = -0.25;
      hand.castShadow = true;
      forearmGroup.add(hand);
    };

    buildArm(this.leftArm, this.leftForearm);
    buildArm(this.rightArm, this.rightForearm);

    // Smooth Articulated Legs & Detailed Running Sneakers
    this.leftLeg.position.set(-0.105, -0.02, 0);
    this.rightLeg.position.set(0.105, -0.02, 0);
    this.hip.add(this.leftLeg, this.rightLeg);

    const buildLeg = (legGroup, shinGroup) => {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.27, 8, 12), matJeans);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      legGroup.add(thigh);

      shinGroup.position.set(0, -0.4, 0);
      legGroup.add(shinGroup);

      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), matJeans);
      shinGroup.add(knee);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.25, 8, 12), matJeans);
      calf.position.y = -0.19;
      calf.castShadow = true;
      shinGroup.add(calf);

      // Ankle cuff
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.054, 0.045, 12), matShoeSole);
      cuff.position.y = -0.35;
      shinGroup.add(cuff);

      // Running sneaker (sole + sculpted upper + toe cap)
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.41, -0.05);
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.14, 6, 10), matShoeSole);
      sole.rotation.x = Math.PI / 2;
      sole.scale.set(1.0, 1.0, 0.45);
      sole.castShadow = true;
      shoeGroup.add(sole);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.12, 6, 10), matShoeUpper);
      upper.rotation.x = Math.PI / 2;
      upper.position.set(0, 0.032, 0.008);
      upper.scale.set(0.95, 0.95, 0.62);
      upper.castShadow = true;
      shoeGroup.add(upper);

      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), matShoeSole);
      toe.position.set(0, 0.025, -0.095);
      toe.scale.set(1.0, 0.55, 1.1);
      shoeGroup.add(toe);

      shinGroup.add(shoeGroup);
    };

    buildLeg(this.leftLeg, this.leftShin);
    buildLeg(this.rightLeg, this.rightShin);

    // Translucent emerald/cyan energy shield aura
    const shieldGeo = new THREE.IcosahedronGeometry(1.12, 2);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.y = 0.95;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);
  }

  getHitbox(targetBox, isSliding) {
    const hw = CONFIG.PLAYER_WIDTH * 0.5;
    const h = isSliding ? CONFIG.PLAYER_HEIGHT_SLIDE : CONFIG.PLAYER_HEIGHT_RUN;
    const p = this.root.position;
    targetBox.min.set(p.x - hw, p.y + 0.05, p.z - 0.28);
    targetBox.max.set(p.x + hw, p.y + h, p.z + 0.28);
    return targetBox;
  }

  triggerStumble() {
    if (this.actions.stumble) {
      this.playAnimState('stumble', 0.08);
    }
  }

  triggerCrash() {
    this.crashed = true;
    this.crashTimer = 0;
    if (this.actions.death) {
      this.playAnimState('death', 0.12);
    }
  }

  reset() {
    this.root.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.gltfPivot.rotation.set(0, 0, 0);
    this.gltfPivot.position.set(0, 0, 0);
    this.gltfPivot.scale.set(1, 1, 1);
    this.gltfFootstepTimer = 0;
    this.oneShotReturnTimer = 0;
    if (this.actions.run) {
      this.playAnimState('run', 0.05);
    }
    this.hip.position.set(0, 0.94, 0);
    this.hip.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftShin.rotation.set(0, 0, 0);
    this.rightShin.rotation.set(0, 0, 0);
    this.runPhase = 0;
    this.rollAngle = 0;
    this.bankAngle = 0;
    this.crashed = false;
    this.crashTimer = 0;
    this.shieldMesh.visible = false;
  }

  update(dt, state) {
    // Shield aura spin & pulse
    if (state.shieldTimer > 0) {
      this.shieldMesh.visible = true;
      this.shieldMesh.rotation.y += dt * 1.9;
      this.shieldMesh.rotation.x += dt * 0.6;
      const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.045;
      this.shieldMesh.scale.setScalar(pulse);
    } else {
      this.shieldMesh.visible = false;
    }

    if (this.crashed) {
      this.crashTimer += dt;
      if (this.gltfModel && this.actions.death && this.gltfMixer) {
        // Real Mixamo falling-back-death.fbx plays once and clamps on final frame
        this.gltfMixer.update(dt);
        this.gltfPivot.rotation.x = THREE.MathUtils.lerp(this.gltfPivot.rotation.x, 0, Math.min(1, dt * 10));
        this.gltfPivot.scale.y = THREE.MathUtils.lerp(this.gltfPivot.scale.y, 1, Math.min(1, dt * 10));
        this.gltfPivot.position.y = THREE.MathUtils.lerp(this.gltfPivot.position.y, 0, Math.min(1, dt * 10));
      } else {
        const t = Math.min(1, this.crashTimer * 3.8);
        this.body.rotation.x = THREE.MathUtils.lerp(0, -1.42, t);
        this.body.position.y = THREE.MathUtils.lerp(0, -0.35, t);
        this.body.position.z = THREE.MathUtils.lerp(0, 0.58, t);
      }
      return;
    }

    // Smooth bank/lean during lane switches
    const targetBank = THREE.MathUtils.clamp(-state.laneVelX * 0.052, -0.4, 0.4);
    this.bankAngle = THREE.MathUtils.lerp(this.bankAngle, targetBank, Math.min(1, dt * 14));
    this.body.rotation.z = this.bankAngle;
    this.body.rotation.y = this.bankAngle * 0.3;

    // Dedicated real GLB runner animation path with retargeted Mixamo FBX clips
    if (this.gltfModel) {
      const speedScale = state.speed
        ? THREE.MathUtils.clamp(state.speed / CONFIG.BASE_SPEED, 0.85, 2.2)
        : 0.7;

      // Determine desired animation state with smooth crossFadeTo transitions
      if (state.mode === 'playing') {
        if (this.currentAnimState === 'stumble') {
          this.oneShotReturnTimer -= dt;
          if (this.oneShotReturnTimer <= 0) {
            this.playAnimState('run', 0.18);
          }
        } else if (state.isSliding && this.actions.slide) {
          if (this.currentAnimState !== 'slide') {
            this.playAnimState('slide', 0.1);
          }
        } else if (!state.isGrounded && this.actions.jump) {
          if (this.currentAnimState !== 'jump') {
            this.playAnimState('jump', 0.09);
          }
        } else if (this.currentAnimState !== 'run') {
          this.playAnimState('run', 0.16);
        }
      } else if (state.mode === 'menu' && this.currentAnimState !== 'run') {
        this.playAnimState('run', 0.15);
      }

      if (this.gltfMixer) {
        if (state.mode === 'menu') {
          this.gltfMixer.update(dt * 0.42);
        } else if (state.mode === 'playing') {
          const animRate = this.currentAnimState === 'run' ? speedScale : 1.05;
          this.gltfMixer.update(dt * animRate);
        }
      }

      // Keep feet grounded cleanly at y = 0 when real FBX clips are playing
      const usingRealSlide = state.isSliding && Boolean(this.actions.slide);
      const usingRealJump = !state.isGrounded && Boolean(this.actions.jump);

      const stumbleTilt =
        state.stumbleTimer > 0 && !this.actions.stumble
          ? Math.sin(performance.now() * 0.036) * 0.16
          : 0;

      if (state.isSliding && !usingRealSlide) {
        this.gltfPivot.rotation.x = THREE.MathUtils.lerp(this.gltfPivot.rotation.x, 0.85, Math.min(1, dt * 18));
        this.gltfPivot.scale.y = THREE.MathUtils.lerp(this.gltfPivot.scale.y, 0.56, Math.min(1, dt * 18));
        this.gltfPivot.position.y = THREE.MathUtils.lerp(this.gltfPivot.position.y, 0.24, Math.min(1, dt * 18));
      } else if (!state.isGrounded && !usingRealJump) {
        const jumpPitch = state.velY > 0 ? -0.18 : 0.12;
        this.gltfPivot.rotation.x = THREE.MathUtils.lerp(this.gltfPivot.rotation.x, jumpPitch, Math.min(1, dt * 12));
        this.gltfPivot.scale.y = THREE.MathUtils.lerp(this.gltfPivot.scale.y, 0.92, Math.min(1, dt * 12));
        this.gltfPivot.position.y = THREE.MathUtils.lerp(this.gltfPivot.position.y, 0, Math.min(1, dt * 12));
      } else {
        this.gltfPivot.rotation.x = THREE.MathUtils.lerp(
          this.gltfPivot.rotation.x,
          state.mode === 'playing' && this.currentAnimState === 'run' ? -0.05 : 0,
          Math.min(1, dt * 12)
        );
        this.gltfPivot.scale.y = THREE.MathUtils.lerp(this.gltfPivot.scale.y, 1.0, Math.min(1, dt * 14));
        this.gltfPivot.position.y = THREE.MathUtils.lerp(this.gltfPivot.position.y, 0, Math.min(1, dt * 14));
      }
      this.gltfPivot.rotation.z = stumbleTilt;

      // Sync footstep audio callbacks while running on the ground
      if (state.mode === 'playing' && state.isGrounded && !state.isSliding && state.onFootstep) {
        this.gltfFootstepTimer += dt * speedScale;
        if (this.gltfFootstepTimer >= 0.31) {
          this.gltfFootstepTimer = 0;
          state.onFootstep();
        }
      }
      return;
    }

    if (state.mode === 'menu') {
      const breath = Math.sin(performance.now() * 0.0026);
      this.hip.position.y = 0.92 + breath * 0.018;
      this.hip.rotation.x = 0;
      this.torso.rotation.set(0.12, 0, 0);
      this.leftArm.rotation.set(0.12 + breath * 0.04, 0, 0.14);
      this.rightArm.rotation.set(-0.08 - breath * 0.04, 0, -0.14);
      this.leftForearm.rotation.x = 0.42;
      this.rightForearm.rotation.x = 0.42;
      this.leftLeg.rotation.x = 0.08;
      this.rightLeg.rotation.x = -0.06;
      this.leftShin.rotation.x = -0.14;
      this.rightShin.rotation.x = -0.14;
      return;
    }

    if (state.isSliding) {
      // Smooth athletic forward tuck roll!
      this.rollAngle += dt * 10.5;
      this.hip.position.y = THREE.MathUtils.lerp(this.hip.position.y, 0.44, Math.min(1, dt * 20));
      this.hip.rotation.x = -this.rollAngle;
      this.torso.rotation.set(0.65, 0, 0);
      this.leftLeg.rotation.x = 1.4;
      this.rightLeg.rotation.x = 1.4;
      this.leftShin.rotation.x = -1.65;
      this.rightShin.rotation.x = -1.65;
      this.leftArm.rotation.x = 1.15;
      this.rightArm.rotation.x = 1.15;
      this.leftForearm.rotation.x = 1.2;
      this.rightForearm.rotation.x = 1.2;
      return;
    } else {
      // Smoothly unwind roll angle back to upright
      this.rollAngle = 0;
      this.hip.rotation.x = THREE.MathUtils.lerp(this.hip.rotation.x, 0, Math.min(1, dt * 18));
    }

    if (!state.isGrounded) {
      const rise = state.velY > 0;
      this.hip.position.y = THREE.MathUtils.lerp(this.hip.position.y, 0.94, Math.min(1, dt * 14));
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, rise ? 0.24 : 0.1, Math.min(1, dt * 10));
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, rise ? 0.92 : 0.34, Math.min(1, dt * 12));
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, rise ? -0.45 : -0.24, Math.min(1, dt * 12));
      this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, rise ? -1.12 : -0.48, Math.min(1, dt * 12));
      this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, rise ? -0.45 : -0.22, Math.min(1, dt * 12));
      this.leftArm.rotation.set(rise ? -0.92 : -0.35, 0, 0.18);
      this.rightArm.rotation.set(rise ? 0.72 : 0.32, 0, -0.18);
      this.leftForearm.rotation.x = 0.72;
      this.rightForearm.rotation.x = 0.72;
      return;
    }

    // Fluid natural running cycle scaled to speed
    const freq = 9.2 + (state.speed / CONFIG.MAX_SPEED) * 6.8;
    this.runPhase += dt * freq;
    const s = Math.sin(this.runPhase);
    const c = Math.cos(this.runPhase);

    const stepSign = s >= 0 ? 1 : -1;
    if (stepSign !== this.lastStepSign) {
      this.lastStepSign = stepSign;
      if (state.onFootstep) state.onFootstep();
    }

    // Stumble wobble when recovering from a graze
    const stumbleTilt = state.stumbleTimer > 0 ? Math.sin(performance.now() * 0.036) * 0.18 : 0;

    this.hip.position.y = 0.94 + Math.abs(c) * 0.088;
    this.torso.rotation.x = 0.22 + Math.abs(s) * 0.035;
    this.torso.rotation.y = s * 0.16;
    this.torso.rotation.z = stumbleTilt;

    this.leftLeg.rotation.x = s * 0.86;
    this.rightLeg.rotation.x = -s * 0.86;
    this.leftShin.rotation.x = Math.min(0, -c * 0.98 - 0.14);
    this.rightShin.rotation.x = Math.min(0, c * 0.98 - 0.14);

    this.leftArm.rotation.set(-s * 0.78, 0, 0.12);
    this.rightArm.rotation.set(s * 0.78, 0, -0.12);
    this.leftForearm.rotation.x = 0.78 + Math.max(0, -s * 0.35);
    this.rightForearm.rotation.x = 0.78 + Math.max(0, s * 0.35);
  }
}
