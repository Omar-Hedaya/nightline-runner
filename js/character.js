import * as THREE from 'three';
import { CONFIG } from './config.js';

export class RunnerCharacter {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    // Optional external GLTF/GLB model support (loaded lazily via dynamic import)
    this.gltfModel = null;
    this.gltfMixer = null;

    // Articulated human fallback joints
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
    this.scene.add(this.root);
  }

  /**
   * Optional hook to load a rigged human .glb runner model via GLTFLoader.
   * Dynamically imports GLTFLoader so initial startup never depends on extra CDN module specifiers.
   */
  async loadExternalModel(url) {
    try {
      const { GLTFLoader } = await import(
        'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/GLTFLoader.js'
      );
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      this.gltfModel = gltf.scene;
      this.gltfModel.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      this.gltfModel.rotation.y = Math.PI;
      this.body.add(this.gltfModel);
      this.humanGroup.visible = false;
      if (gltf.animations && gltf.animations.length > 0) {
        this.gltfMixer = new THREE.AnimationMixer(this.gltfModel);
        this.gltfMixer.clipAction(gltf.animations[0]).play();
      }
      return true;
    } catch {
      return false;
    }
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

  triggerCrash() {
    this.crashed = true;
    this.crashTimer = 0;
  }

  reset() {
    this.root.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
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
    if (this.gltfMixer) {
      this.gltfMixer.update(dt * (state.speed ? Math.max(0.8, state.speed / CONFIG.BASE_SPEED) : 0.6));
    }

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
      const t = Math.min(1, this.crashTimer * 3.8);
      this.body.rotation.x = THREE.MathUtils.lerp(0, -1.42, t);
      this.body.position.y = THREE.MathUtils.lerp(0, -0.35, t);
      this.body.position.z = THREE.MathUtils.lerp(0, 0.58, t);
      return;
    }

    // Smooth bank/lean during lane switches
    const targetBank = THREE.MathUtils.clamp(-state.laneVelX * 0.052, -0.4, 0.4);
    this.bankAngle = THREE.MathUtils.lerp(this.bankAngle, targetBank, Math.min(1, dt * 14));
    this.body.rotation.z = this.bankAngle;
    this.body.rotation.y = this.bankAngle * 0.3;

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
