import * as THREE from 'three';
import { CONFIG } from './config.js';

export class RunnerCharacter {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    // Articulated joints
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
    this.lastStepSign = 1;
    this.bankAngle = 0;
    this.crashed = false;
    this.crashTimer = 0;

    this._buildMesh();
    this.scene.add(this.root);
  }

  _buildMesh() {
    const matJacket = new THREE.MeshStandardMaterial({
      color: 0x1d2d44,
      roughness: 0.62,
      metalness: 0.12,
    });
    const matTrim = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.25,
    });
    const matPants = new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.78,
      metalness: 0.08,
    });
    const matSkin = new THREE.MeshStandardMaterial({
      color: 0xc99372,
      roughness: 0.65,
      metalness: 0.02,
    });
    const matShoe = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      roughness: 0.45,
      metalness: 0.1,
    });
    const matPack = new THREE.MeshStandardMaterial({
      color: 0x2b303a,
      roughness: 0.7,
      metalness: 0.2,
    });
    const matGlowStrip = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Hip root at standing height
    this.hip.position.set(0, 0.92, 0);
    this.body.add(this.hip);

    // Torso
    this.torso.position.set(0, 0.05, 0);
    this.hip.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.26), matJacket);
    chest.position.y = 0.28;
    chest.castShadow = true;
    this.torso.add(chest);

    // Reflective amber stripe across jacket back
    const jacketStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.28), matTrim);
    jacketStripe.position.y = 0.32;
    this.torso.add(jacketStripe);

    // Backpack facing camera (+Z is behind player when running along -Z)
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), matPack);
    pack.position.set(0, 0.29, 0.19);
    pack.castShadow = true;
    this.torso.add(pack);

    // Glowing cyan runner strip on backpack
    const packLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.03), matGlowStrip);
    packLight.position.set(0, 0.38, 0.28);
    this.torso.add(packLight);

    // Head & hood/cap
    this.head.position.set(0, 0.62, 0);
    this.torso.add(this.head);

    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.27, 0.26), matSkin);
    skull.position.y = 0.14;
    skull.castShadow = true;
    this.head.add(skull);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.31), matJacket);
    hood.position.set(0, 0.24, 0.02);
    hood.castShadow = true;
    this.head.add(hood);

    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.14), matTrim);
    brim.position.set(0, 0.21, -0.16);
    this.head.add(brim);

    // Arms
    this.leftArm.position.set(-0.3, 0.48, 0);
    this.rightArm.position.set(0.3, 0.48, 0);
    this.torso.add(this.leftArm, this.rightArm);

    const upperArmGeo = new THREE.BoxGeometry(0.14, 0.3, 0.14);
    const forearmGeo = new THREE.BoxGeometry(0.12, 0.28, 0.12);

    const lUpper = new THREE.Mesh(upperArmGeo, matJacket);
    lUpper.position.y = -0.13;
    lUpper.castShadow = true;
    this.leftArm.add(lUpper);
    this.leftForearm.position.set(0, -0.27, 0);
    this.leftArm.add(this.leftForearm);
    const lFore = new THREE.Mesh(forearmGeo, matTrim);
    lFore.position.y = -0.12;
    lFore.castShadow = true;
    this.leftForearm.add(lFore);

    const rUpper = new THREE.Mesh(upperArmGeo, matJacket);
    rUpper.position.y = -0.13;
    rUpper.castShadow = true;
    this.rightArm.add(rUpper);
    this.rightForearm.position.set(0, -0.27, 0);
    this.rightArm.add(this.rightForearm);
    const rFore = new THREE.Mesh(forearmGeo, matTrim);
    rFore.position.y = -0.12;
    rFore.castShadow = true;
    this.rightForearm.add(rFore);

    // Legs
    this.leftLeg.position.set(-0.13, 0, 0);
    this.rightLeg.position.set(0.13, 0, 0);
    this.hip.add(this.leftLeg, this.rightLeg);

    const thighGeo = new THREE.BoxGeometry(0.17, 0.42, 0.17);
    const shinGeo = new THREE.BoxGeometry(0.14, 0.39, 0.14);
    const shoeGeo = new THREE.BoxGeometry(0.17, 0.11, 0.3);

    const lThigh = new THREE.Mesh(thighGeo, matPants);
    lThigh.position.y = -0.2;
    lThigh.castShadow = true;
    this.leftLeg.add(lThigh);
    this.leftShin.position.set(0, -0.4, 0);
    this.leftLeg.add(this.leftShin);
    const lShinMesh = new THREE.Mesh(shinGeo, matPants);
    lShinMesh.position.y = -0.18;
    lShinMesh.castShadow = true;
    this.leftShin.add(lShinMesh);
    const lShoe = new THREE.Mesh(shoeGeo, matShoe);
    lShoe.position.set(0, -0.39, -0.05);
    lShoe.castShadow = true;
    this.leftShin.add(lShoe);

    const rThigh = new THREE.Mesh(thighGeo, matPants);
    rThigh.position.y = -0.2;
    rThigh.castShadow = true;
    this.rightLeg.add(rThigh);
    this.rightShin.position.set(0, -0.4, 0);
    this.rightLeg.add(this.rightShin);
    const rShinMesh = new THREE.Mesh(shinGeo, matPants);
    rShinMesh.position.y = -0.18;
    rShinMesh.castShadow = true;
    this.rightShin.add(rShinMesh);
    const rShoe = new THREE.Mesh(shoeGeo, matShoe);
    rShoe.position.set(0, -0.39, -0.05);
    rShoe.castShadow = true;
    this.rightShin.add(rShoe);

    // Translucent emerald/cyan shield bubble
    const shieldGeo = new THREE.IcosahedronGeometry(1.12, 1);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      wireframe: true,
      transparent: true,
      opacity: 0.48,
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
    this.hip.position.set(0, 0.92, 0);
    this.hip.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftShin.rotation.set(0, 0, 0);
    this.rightShin.rotation.set(0, 0, 0);
    this.runPhase = 0;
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
      this.shieldMesh.rotation.x += dt * 0.7;
      const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.05;
      this.shieldMesh.scale.setScalar(pulse);
    } else {
      this.shieldMesh.visible = false;
    }

    if (this.crashed) {
      this.crashTimer += dt;
      const t = Math.min(1, this.crashTimer * 3.8);
      this.body.rotation.x = THREE.MathUtils.lerp(0, -1.42, t);
      this.body.position.y = THREE.MathUtils.lerp(0, -0.35, t);
      this.body.position.z = THREE.MathUtils.lerp(0, 0.6, t);
      return;
    }

    // Smooth bank/lean during lane switch
    const targetBank = THREE.MathUtils.clamp(-state.laneVelX * 0.055, -0.42, 0.42);
    this.bankAngle = THREE.MathUtils.lerp(this.bankAngle, targetBank, Math.min(1, dt * 14));
    this.body.rotation.z = this.bankAngle;
    this.body.rotation.y = this.bankAngle * 0.35;

    if (state.mode === 'menu') {
      // Idle confident crouch breathing on title screen
      const breath = Math.sin(performance.now() * 0.0025);
      this.hip.position.y = 0.91 + breath * 0.025;
      this.torso.rotation.x = 0.14;
      this.leftArm.rotation.x = 0.15 + breath * 0.04;
      this.rightArm.rotation.x = -0.15 - breath * 0.04;
      this.leftLeg.rotation.x = 0.08;
      this.rightLeg.rotation.x = -0.08;
      this.leftShin.rotation.x = -0.15;
      this.rightShin.rotation.x = -0.15;
      return;
    }

    if (state.isSliding) {
      // Low athletic slide posture
      this.hip.position.y = THREE.MathUtils.lerp(this.hip.position.y, 0.34, Math.min(1, dt * 22));
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, -0.95, Math.min(1, dt * 20));
      this.leftLeg.rotation.x = 1.25;
      this.rightLeg.rotation.x = 1.05;
      this.leftShin.rotation.x = -0.35;
      this.rightShin.rotation.x = -0.95;
      this.leftArm.rotation.x = -0.75;
      this.rightArm.rotation.x = 0.55;
      this.leftForearm.rotation.x = 0.4;
      this.rightForearm.rotation.x = 0.4;
      return;
    }

    if (!state.isGrounded) {
      // Dynamic mid-air jump tuck
      const rise = state.velY > 0;
      this.hip.position.y = THREE.MathUtils.lerp(this.hip.position.y, 0.92, Math.min(1, dt * 14));
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, rise ? 0.25 : 0.08, Math.min(1, dt * 10));
      this.leftLeg.rotation.x = rise ? 0.9 : 0.35;
      this.rightLeg.rotation.x = rise ? -0.45 : -0.25;
      this.leftShin.rotation.x = rise ? -1.1 : -0.5;
      this.rightShin.rotation.x = rise ? -0.55 : -0.25;
      this.leftArm.rotation.x = rise ? -0.95 : -0.4;
      this.rightArm.rotation.x = rise ? 0.75 : 0.35;
      this.leftForearm.rotation.x = 0.6;
      this.rightForearm.rotation.x = 0.6;
      return;
    }

    // Running cycle scaled to ground speed
    const freq = 9.5 + (state.speed / CONFIG.MAX_SPEED) * 6.5;
    this.runPhase += dt * freq;
    const s = Math.sin(this.runPhase);
    const c = Math.cos(this.runPhase);

    // Fire footstep audio callback on alternating zero-crossings
    const stepSign = s >= 0 ? 1 : -1;
    if (stepSign !== this.lastStepSign) {
      this.lastStepSign = stepSign;
      if (state.onFootstep) state.onFootstep();
    }

    // Stumble wobble if recently grazed
    const stumbleShake = state.stumbleTimer > 0 ? Math.sin(performance.now() * 0.04) * 0.09 : 0;

    this.hip.position.y = 0.92 + Math.abs(c) * 0.095;
    this.torso.rotation.x = 0.24 + Math.abs(s) * 0.04;
    this.torso.rotation.y = s * 0.14 + stumbleShake;

    this.leftLeg.rotation.x = s * 0.88;
    this.rightLeg.rotation.x = -s * 0.88;
    this.leftShin.rotation.x = Math.min(0, -c * 0.95 - 0.15);
    this.rightShin.rotation.x = Math.min(0, c * 0.95 - 0.15);

    this.leftArm.rotation.x = -s * 0.82;
    this.rightArm.rotation.x = s * 0.82;
    this.leftForearm.rotation.x = 0.65 + Math.max(0, -s * 0.35);
    this.rightForearm.rotation.x = 0.65 + Math.max(0, s * 0.35);
  }
}
