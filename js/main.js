import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createProceduralTextures } from './textures.js?v=9';
import { SoundEngine } from './audio.js';
import { EnvironmentManager } from './environment.js?v=9';
import { RunnerCharacter } from './character.js?v=6';
import { ObstacleManager } from './obstacles.js?v=7';
import { InputController } from './controls.js';
import { UIManager } from './ui.js?v=2';

function vibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported browsers
  }
}

class NightlineGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Cap pixel ratio to 2 for crisp visuals and smooth 60 FPS on mobile GPUs
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.FOG_COLOR);
    this.scene.fog = new THREE.FogExp2(CONFIG.FOG_COLOR, CONFIG.FOG_DENSITY);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.CAM_BASE_FOV,
      window.innerWidth / window.innerHeight,
      0.1,
      360
    );

    // Daytime lighting rig
    this.lighting = this._setupLights();

    // Subsystems (EnvironmentManager generates PMREM sky reflections onto scene.environment)
    this.textures = createProceduralTextures(this.renderer);
    this.sound = new SoundEngine();
    this.env = new EnvironmentManager(this.scene, this.renderer, this.textures);
    this.env.loadProps();
    this.character = new RunnerCharacter(this.scene);
    this.obstacles = new ObstacleManager(this.scene, this.textures);

    this.ui = new UIManager({
      onStart: () => this.startGame(),
      onPause: () => this.togglePause(),
      onResume: () => this.resumeGame(),
      onRestart: () => this.startGame(),
      onToggleMute: () => this.toggleMute(),
    });

    this.controls = new InputController(this.canvas, {
      onLeft: () => this.handleLaneInput(-1),
      onRight: () => this.handleLaneInput(1),
      onJump: () => this.handleJump(),
      onSlide: () => this.handleSlide(),
      onPause: () => this.togglePause(),
      onMute: () => this.toggleMute(),
    });

    // Game state
    this.assetsReady = false;
    this.mode = 'menu';
    this.currentLane = 1;
    this.prevLane = 1;
    this.laneX = 0;
    this.laneVelX = 0;
    this.playerY = 0;
    this.groundY = 0;
    this.onRoof = false;
    this.onRamp = false;
    this.playerZ = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.fastFalling = false;
    this.slideTimer = 0;
    this.dustTick = 0;
    this.speed = CONFIG.BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.multiplier = 1;
    this.magnetTimer = 0;
    this.shieldTimer = 0;
    this.stumbleTimer = 0;
    this.invulnTimer = 0;
    this.cameraShake = 0;
    this.headBobPhase = 0;
    this.footstepToggle = false;
    this.playerBox = new THREE.Box3();
    this.lastFrameTime = performance.now();
    this.menuOrbitTime = 0;

    this.camera.position.set(0, CONFIG.CAM_HEIGHT, CONFIG.CAM_DISTANCE);
    this.camera.lookAt(0, 1.5, -CONFIG.CAM_LOOK_AHEAD);

    window.addEventListener('resize', () => this._onResize());
    this.ui.setMode('menu');
    this._loadCoreAssets();
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadCoreAssets() {
    const coreAssets = new Set(['runner', 'train', 'slide', 'jump', 'stumble', 'death']);
    const done = new Set();
    const total = coreAssets.size;
    let finished = false;

    const finalize = () => {
      if (finished) return;
      finished = true;
      this.assetsReady = true;
      this.ui.setLoadingProgress(total, total);
      this.ui.setAssetsReady();
    };

    const markDone = (key) => {
      if (finished || !coreAssets.has(key) || done.has(key)) return;
      done.add(key);
      this.ui.setLoadingProgress(done.size, total);
      if (done.size >= total) {
        finalize();
      }
    };

    // Safe 8.5s timeout fallback so mobile users never get stuck on loading screen
    setTimeout(finalize, 8500);

    this.character.loadExternalModel('./assets/runner-compressed.glb', markDone);
    this.obstacles.loadTrainModel('./assets/train.glb').finally(() => markDone('train'));
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0x7aaee0, 0x3a3530, 0.58);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffe6be, 2.85);
    dirLight.position.set(22, 22, 14);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 90;
    const d = 18;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0004;
    this.scene.add(dirLight);
    this.scene.add(dirLight.target);

    const rim = new THREE.DirectionalLight(0x8bb8e8, 0.35);
    rim.position.set(-16, 10, -28);
    this.scene.add(rim);

    return { hemi, dirLight, rim };
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  }

  startGame() {
    if (!this.assetsReady) return;
    this.sound.unlock();
    this.mode = 'playing';
    this.currentLane = 1;
    this.prevLane = 1;
    this.laneX = 0;
    this.laneVelX = 0;
    this.playerY = 0;
    this.groundY = 0;
    this.onRoof = false;
    this.onRamp = false;
    this.playerZ = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.fastFalling = false;
    this.slideTimer = 0;
    this.dustTick = 0;
    this.speed = CONFIG.BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.multiplier = 1;
    this.magnetTimer = 0;
    this.shieldTimer = 0;
    this.stumbleTimer = 0;
    this.invulnTimer = 0;
    this.cameraShake = 0;
    this.headBobPhase = 0;

    this.env.reset();
    this.character.reset();
    this.obstacles.reset();
    this.ui.setZoneName('RAIL YARD');
    this.ui.setMode('playing');
    this.ui.setLaneWarnings([false, false, false]);
    this.ui.updateHUD(this);
  }

  togglePause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.ui.setMode('paused');
    } else if (this.mode === 'paused') {
      this.resumeGame();
    }
  }

  resumeGame() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.lastFrameTime = performance.now();
    this.ui.setMode('playing');
  }

  toggleMute() {
    this.sound.unlock();
    const next = !this.sound.muted;
    this.sound.setMuted(next);
    this.ui.setMuted(next);
  }

  handleLaneInput(dir) {
    if (this.mode !== 'playing') return;
    this.sound.unlock();
    const nextLane = THREE.MathUtils.clamp(this.currentLane + dir, 0, CONFIG.LANE_COUNT - 1);
    if (nextLane !== this.currentLane) {
      this.prevLane = this.currentLane;
      this.currentLane = nextLane;
      this.sound.playLaneSwitch();
    }
  }

  handleJump() {
    if (this.mode === 'menu') {
      if (this.assetsReady) this.startGame();
      return;
    }
    if (this.mode !== 'playing') return;
    this.sound.unlock();
    if (this.isGrounded) {
      this.isGrounded = false;
      this.isSliding = false;
      this.fastFalling = false;
      this.slideTimer = 0;
      this.velY = CONFIG.JUMP_VELOCITY;
      this.env.spawnDustBurst(this.laneX, this.groundY, this.playerZ, 5, 0.9);
      this.sound.playJump();
    }
  }

  handleSlide() {
    if (this.mode !== 'playing') return;
    this.sound.unlock();
    if (!this.isGrounded) {
      this.velY = Math.min(this.velY, -26);
      this.fastFalling = true;
    }
    this.isSliding = true;
    this.slideTimer = CONFIG.SLIDE_DURATION;
    this.env.spawnDustBurst(this.laneX, this.groundY, this.playerZ, 5, 0.85);
    this.sound.playSlide();
  }

  _handleCollision(obj) {
    if (this.invulnTimer > 0) return;

    // Shield absorbs 1 direct crash
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.invulnTimer = 0.85;
      this.cameraShake = 0.58;
      vibrate(60);
      this.sound.playShieldBreak();
      this.ui.flashShield();
      this.ui.showToast('SHIELD SAVED!');
      this.obstacles.deactivateObstacle(obj);
      return;
    }

    // Stumble Recovery: side-grazing a train OR barrier triggers a stumble warning (3s window)
    const isSideGraze =
      (obj.type === 'train' &&
        Math.abs(this.laneX - obj.mesh.position.x) > obj.width * 0.3 &&
        this.playerZ < obj.mesh.position.z + obj.length * 0.48 &&
        this.playerZ > obj.mesh.position.z - obj.length * 0.48) ||
      (obj.type === 'barrier' && Math.abs(this.laneX - obj.mesh.position.x) > 0.72);

    if (isSideGraze && this.stumbleTimer <= 0) {
      this.stumbleTimer = CONFIG.STUMBLE_WINDOW;
      this.invulnTimer = 0.65;
      this.currentLane = this.prevLane;
      this.speed = Math.max(CONFIG.BASE_SPEED, this.speed * 0.84);
      this.cameraShake = 0.46;
      vibrate(60);
      this.character.triggerStumble();
      this.sound.playStumble();
      this.ui.flashHit();
      this.ui.showToast('STUMBLED! WATCH OUT');
      return;
    }

    // Direct hit (or second hit within 3s stumble window) ends the run
    this.mode = 'gameover';
    this.cameraShake = 0.95;
    vibrate([80, 40, 120]);
    this.character.triggerCrash();
    this.env.spawnDustBurst(this.laneX, this.groundY, this.playerZ, 12, 1.35);
    this.sound.playCrash();
    this.ui.flashHit();
    this.ui.showGameOver({
      score: this.score,
      distance: this.distance,
      coins: this.coins,
    });
  }

  _updatePlaying(dt) {
    this.speed = Math.min(CONFIG.MAX_SPEED, this.speed + CONFIG.SPEED_ACCEL * dt);
    const stepZ = this.speed * dt;
    this.playerZ -= stepZ;
    this.distance += stepZ;

    this.multiplier = Math.min(5, 1 + Math.floor(this.distance / 250));
    this.score += stepZ * CONFIG.DISTANCE_SCORE_RATE * this.multiplier;

    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.stumbleTimer > 0) this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const targetX = CONFIG.LANE_POSITIONS[this.currentLane];
    const prevX = this.laneX;
    this.laneX = THREE.MathUtils.lerp(this.laneX, targetX, Math.min(1, dt * CONFIG.LANE_SWITCH_SPEED));
    this.laneVelX = (this.laneX - prevX) / Math.max(dt, 0.001);

    // Dynamic ground height for ramps & train-top running
    const groundInfo = this.obstacles.getGroundHeight(this.laneX, this.playerZ, this.playerY);
    this.groundY = groundInfo.groundY;
    this.onRoof = groundInfo.onRoof;
    this.onRamp = groundInfo.onRamp;

    // If runner runs off the end of a train roof or switches lanes off a roof, drop with gravity
    if (this.isGrounded && this.playerY > this.groundY + 0.35 && !this.onRamp) {
      this.isGrounded = false;
      this.velY = 0;
    }

    if (this.isGrounded) {
      this.playerY = this.groundY;
    } else {
      const grav = this.velY > 0 ? CONFIG.GRAVITY : CONFIG.FAST_FALL_GRAVITY;
      this.velY -= grav * dt;
      this.playerY += this.velY * dt;
      if (this.playerY <= this.groundY) {
        this.playerY = this.groundY;
        const heavy = this.fastFalling || this.velY < -18;
        this.velY = 0;
        this.isGrounded = true;
        this.fastFalling = false;
        this.env.spawnDustBurst(this.laneX, this.groundY, this.playerZ, heavy ? 11 : 6, heavy ? 1.25 : 0.9);
        this.sound.playLand(heavy);
        if (heavy) this.cameraShake = Math.max(this.cameraShake, 0.24);
      }
    }

    // Slide / roll timer + rolling dust puff trail
    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.isGrounded) {
        this.dustTick += dt;
        if (this.dustTick > 0.075) {
          this.dustTick = 0;
          this.env.spawnDustBurst(this.laneX, this.groundY, this.playerZ + 0.2, 2, 0.65);
        }
      }
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }

    this.character.root.position.set(this.laneX, this.playerY, this.playerZ);
    this.character.updateBlobShadow(this.laneX, this.playerZ, this.playerY, this.groundY);
    this.character.update(dt, {
      mode: 'playing',
      speed: this.speed,
      laneVelX: this.laneVelX,
      isGrounded: this.isGrounded,
      isSliding: this.isSliding,
      velY: this.velY,
      shieldTimer: this.shieldTimer,
      stumbleTimer: this.stumbleTimer,
      onFootstep: () => {
        if (this.isGrounded && !this.isSliding) {
          this.footstepToggle = !this.footstepToggle;
          this.sound.playFootstep(this.footstepToggle || this.onRoof);
        }
      },
    });

    // Update environment chunks, PMREM lighting & dynamic 400m zones
    this.env.update(dt, this.playerZ, this.distance, this.lighting, (zoneName) => {
      this.ui.setZoneName(zoneName);
      this.ui.showToast(`ENTERING ${zoneName}`);
    });

    // Keep sunlight shadow frustum locked near runner at a dramatic raking angle
    this.lighting.dirLight.position.set(this.laneX + 22, 22, this.playerZ + 14);
    this.lighting.dirLight.target.position.set(this.laneX, 0, this.playerZ - 14);

    // Update obstacles, headlight SpotLight reflection, ramps, and Near-Miss Bonus detection
    const inTunnel = this.env.activeZoneIndex === 2;
    const warnings = this.obstacles.update(
      dt,
      this.playerZ,
      this.character.root.position,
      this.distance,
      this.magnetTimer > 0,
      inTunnel,
      () => this.sound.playTrainHorn(),
      () => {
        this.score += CONFIG.NEAR_MISS_BONUS;
        this.cameraShake = Math.max(this.cameraShake, 0.22);
        vibrate(30);
        this.sound.playNearMiss();
        this.ui.showBonusPop(`+${CONFIG.NEAR_MISS_BONUS} NEAR MISS`);
      }
    );
    this.ui.setLaneWarnings(warnings);

    this.obstacles.checkCollections(
      this.character.root.position,
      () => {
        this.coins += 1;
        this.score += CONFIG.COIN_SCORE * this.multiplier;
        this.sound.playCoin();
      },
      (kind) => {
        this.sound.playPowerup();
        if (kind === 'magnet') {
          this.magnetTimer = CONFIG.MAGNET_DURATION;
          this.ui.showToast('COIN MAGNET • 10s');
        } else {
          this.shieldTimer = CONFIG.SHIELD_DURATION;
          this.ui.showToast('SPEED SHIELD');
        }
      }
    );

    this.character.getHitbox(this.playerBox, this.isSliding);
    const col = this.obstacles.checkCollisions(this.playerBox, this.playerY, this.onRamp);
    if (col.hit) {
      this._handleCollision(col.obj);
    }

    // Dynamic follow camera (tracks train-top elevation smoothly!)
    const speedRatio = (this.speed - CONFIG.BASE_SPEED) / (CONFIG.MAX_SPEED - CONFIG.BASE_SPEED);
    this.ui.updateSpeedLines(speedRatio);

    const targetFov = THREE.MathUtils.lerp(CONFIG.CAM_BASE_FOV, CONFIG.CAM_MAX_FOV, speedRatio);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4.5));
    this.camera.updateProjectionMatrix();

    this.headBobPhase += dt * (9.0 + speedRatio * 5.0);
    const bob = this.isGrounded && !this.isSliding ? Math.sin(this.headBobPhase * 2) * 0.05 : 0;

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0) {
      shakeX = (Math.random() - 0.5) * this.cameraShake * 0.85;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 0.85;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.5);
    }

    const camTargetX = this.laneX * 0.72 + shakeX;
    const camTargetY = CONFIG.CAM_HEIGHT + this.groundY * 0.82 + (this.playerY - this.groundY) * 0.38 + bob + shakeY;
    const camTargetZ = this.playerZ + CONFIG.CAM_DISTANCE;

    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camTargetX, Math.min(1, dt * 9));
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camTargetY, Math.min(1, dt * 10));
    this.camera.position.z = camTargetZ;
    this.camera.lookAt(
      this.laneX * 0.5,
      1.55 + this.groundY * 0.8 + (this.playerY - this.groundY) * 0.28,
      this.playerZ - CONFIG.CAM_LOOK_AHEAD
    );

    this.ui.updateHUD(this);
  }

  _updateMenu(dt) {
    this.menuOrbitTime += dt;
    this.env.update(dt, 0, 0, this.lighting);
    this.character.updateBlobShadow(0, 0, 0, 0);
    this.character.update(dt, {
      mode: 'menu',
      speed: CONFIG.BASE_SPEED,
      laneVelX: 0,
      isGrounded: true,
      isSliding: false,
      velY: 0,
      shieldTimer: 0,
      stumbleTimer: 0,
    });
    const swayX = Math.sin(this.menuOrbitTime * 0.45) * 1.85;
    this.camera.position.set(swayX, 3.35, 6.6);
    this.camera.lookAt(0, 1.45, -16);
  }

  _updateGameOver(dt) {
    this.character.updateBlobShadow(this.laneX, this.playerZ, this.playerY, this.groundY);
    this.character.update(dt, {
      mode: 'gameover',
      speed: 0,
      laneVelX: 0,
      isGrounded: true,
      isSliding: false,
      velY: 0,
      shieldTimer: 0,
      stumbleTimer: 0,
    });
    this.env.update(dt * 0.25, this.playerZ, this.distance, this.lighting);

    if (this.cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.3;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.3;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    }
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) * 0.001));
    this.lastFrameTime = now;

    if (this.mode === 'playing') {
      this._updatePlaying(dt);
    } else if (this.mode === 'menu') {
      this._updateMenu(dt);
    } else if (this.mode === 'gameover') {
      this._updateGameOver(dt);
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._loop(t));
  }
}

new NightlineGame();
