import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createProceduralTextures } from './textures.js';
import { SoundEngine } from './audio.js';
import { EnvironmentManager } from './environment.js';
import { RunnerCharacter } from './character.js';
import { ObstacleManager } from './obstacles.js';
import { InputController } from './controls.js';
import { UIManager } from './ui.js';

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
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.FOG_COLOR);
    this.scene.fog = new THREE.FogExp2(CONFIG.FOG_COLOR, CONFIG.FOG_DENSITY);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.CAM_BASE_FOV,
      window.innerWidth / window.innerHeight,
      0.1,
      360
    );

    // Core lighting rig
    this._setupLights();

    // Subsystems
    this.textures = createProceduralTextures(this.renderer);
    this.sound = new SoundEngine();
    this.env = new EnvironmentManager(this.scene, this.textures);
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
    this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
    this.currentLane = 1;
    this.prevLane = 1;
    this.laneX = 0;
    this.laneVelX = 0;
    this.playerY = 0;
    this.playerZ = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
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

    // Warm up camera look
    this.camera.position.set(0, CONFIG.CAM_HEIGHT, CONFIG.CAM_DISTANCE);
    this.camera.lookAt(0, 1.5, -CONFIG.CAM_LOOK_AHEAD);

    window.addEventListener('resize', () => this._onResize());
    this.ui.setMode('menu');
    requestAnimationFrame((t) => this._loop(t));
  }

  _setupLights() {
    // Cool dusk sky vs warm wet-ground bounce
    const hemi = new THREE.HemisphereLight(0x7ca2d4, 0x3b2c25, 0.95);
    this.scene.add(hemi);

    // Moonlight / twilight key light with soft PCF shadows
    this.dirLight = new THREE.DirectionalLight(0xc2d8ff, 1.35);
    this.dirLight.position.set(-14, 24, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 90;
    const d = 18;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Subtle warm sodium rim light from behind player horizon
    const rim = new THREE.DirectionalLight(0xffb470, 0.45);
    rim.position.set(12, 8, -32);
    this.scene.add(rim);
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
    this.sound.unlock();
    this.mode = 'playing';
    this.currentLane = 1;
    this.prevLane = 1;
    this.laneX = 0;
    this.laneVelX = 0;
    this.playerY = 0;
    this.playerZ = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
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
      this.startGame();
      return;
    }
    if (this.mode !== 'playing') return;
    this.sound.unlock();
    if (this.isGrounded) {
      this.isGrounded = false;
      this.isSliding = false;
      this.slideTimer = 0;
      this.velY = CONFIG.JUMP_VELOCITY;
      this.sound.playJump();
    }
  }

  handleSlide() {
    if (this.mode !== 'playing') return;
    this.sound.unlock();
    if (!this.isGrounded) {
      // Fast-fall slam straight into a slide
      this.velY = Math.min(this.velY, -22);
    }
    this.isSliding = true;
    this.slideTimer = CONFIG.SLIDE_DURATION;
    this.sound.playSlide();
  }

  _handleCollision(obj) {
    if (this.invulnTimer > 0) return;

    // Speed Shield absorbs a direct hit!
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.invulnTimer = 0.85;
      this.cameraShake = 0.55;
      this.sound.playShieldBreak();
      this.ui.flashShield();
      this.ui.showToast('SHIELD SAVED!');
      this.obstacles.deactivateObstacle(obj);
      return;
    }

    // Fair side-graze detection against trains: push back & stumble warning
    const isTrainSideGraze =
      obj.type === 'train' &&
      Math.abs(this.laneX - obj.mesh.position.x) > obj.width * 0.34 &&
      this.playerZ < obj.mesh.position.z + obj.length * 0.45 &&
      this.playerZ > obj.mesh.position.z - obj.length * 0.45;

    if (isTrainSideGraze && this.stumbleTimer <= 0) {
      this.stumbleTimer = CONFIG.STUMBLE_WINDOW;
      this.invulnTimer = 0.65;
      this.currentLane = this.prevLane;
      this.speed = Math.max(CONFIG.BASE_SPEED, this.speed * 0.84);
      this.cameraShake = 0.42;
      this.sound.playStumble();
      this.ui.flashHit();
      this.ui.showToast('GRAZED! WATCH OUT');
      return;
    }

    // Direct hit ends the run
    this.mode = 'gameover';
    this.cameraShake = 0.95;
    this.character.triggerCrash();
    this.sound.playCrash();
    this.ui.flashHit();
    this.ui.showGameOver({
      score: this.score,
      distance: this.distance,
      coins: this.coins,
    });
  }

  _updatePlaying(dt) {
    // Smooth speed escalation
    this.speed = Math.min(CONFIG.MAX_SPEED, this.speed + CONFIG.SPEED_ACCEL * dt);
    const stepZ = this.speed * dt;
    this.playerZ -= stepZ;
    this.distance += stepZ;

    // Escalating distance multiplier (x1 up to x5)
    this.multiplier = Math.min(5, 1 + Math.floor(this.distance / 250));
    this.score += stepZ * CONFIG.DISTANCE_SCORE_RATE * this.multiplier;

    // Timers
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.stumbleTimer > 0) this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Smooth horizontal lane transition with velocity for banking
    const targetX = CONFIG.LANE_POSITIONS[this.currentLane];
    const prevX = this.laneX;
    this.laneX = THREE.MathUtils.lerp(this.laneX, targetX, Math.min(1, dt * CONFIG.LANE_SWITCH_SPEED));
    this.laneVelX = (this.laneX - prevX) / Math.max(dt, 0.001);

    // Vertical jump & fast-fall gravity
    if (!this.isGrounded) {
      const grav = this.velY > 0 ? CONFIG.GRAVITY : CONFIG.FAST_FALL_GRAVITY;
      this.velY -= grav * dt;
      this.playerY += this.velY * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velY = 0;
        this.isGrounded = true;
      }
    }

    // Slide timer
    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }

    // Update character transform & procedural animation
    this.character.root.position.set(this.laneX, this.playerY, this.playerZ);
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
          this.sound.playFootstep(this.footstepToggle);
        }
      },
    });

    // Update environment chunks, sky, skyline & rain
    this.env.update(dt, this.playerZ);

    // Keep directional shadow frustum locked near the runner for razor-sharp shadows
    this.dirLight.position.set(this.laneX - 14, 24, this.playerZ + 14);
    this.dirLight.target.position.set(this.laneX, 0, this.playerZ - 14);

    // Update pooled obstacles, oncoming trains & coins
    const warnings = this.obstacles.update(
      dt,
      this.playerZ,
      this.character.root.position,
      this.distance,
      this.magnetTimer > 0,
      () => this.sound.playTrainHorn()
    );
    this.ui.setLaneWarnings(warnings);

    // Collections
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
          this.ui.showToast('COIN MAGNET');
        } else {
          this.shieldTimer = CONFIG.SHIELD_DURATION;
          this.ui.showToast('SPEED SHIELD');
        }
      }
    );

    // Box3 Collision Detection
    this.character.getHitbox(this.playerBox, this.isSliding);
    const col = this.obstacles.checkCollisions(this.playerBox);
    if (col.hit) {
      this._handleCollision(col.obj);
    }

    // Dynamic third-person follow camera (head-bob, FOV boost, shake)
    const speedRatio = (this.speed - CONFIG.BASE_SPEED) / (CONFIG.MAX_SPEED - CONFIG.BASE_SPEED);
    const targetFov = THREE.MathUtils.lerp(CONFIG.CAM_BASE_FOV, CONFIG.CAM_MAX_FOV, speedRatio);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4.5));
    this.camera.updateProjectionMatrix();

    this.headBobPhase += dt * (9.0 + speedRatio * 5.0);
    const bob = this.isGrounded && !this.isSliding ? Math.sin(this.headBobPhase * 2) * 0.055 : 0;

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0) {
      shakeX = (Math.random() - 0.5) * this.cameraShake * 0.85;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 0.85;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.4);
    }

    const camTargetX = this.laneX * 0.72 + shakeX;
    const camTargetY = CONFIG.CAM_HEIGHT + this.playerY * 0.38 + bob + shakeY;
    const camTargetZ = this.playerZ + CONFIG.CAM_DISTANCE;

    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camTargetX, Math.min(1, dt * 9));
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camTargetY, Math.min(1, dt * 10));
    this.camera.position.z = camTargetZ;
    this.camera.lookAt(this.laneX * 0.5, 1.55 + this.playerY * 0.28, this.playerZ - CONFIG.CAM_LOOK_AHEAD);

    this.ui.updateHUD(this);
  }

  _updateMenu(dt) {
    this.menuOrbitTime += dt;
    this.env.update(dt, 0);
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
    // Cinematic slow sway behind runner looking down the rainy lit tracks
    const swayX = Math.sin(this.menuOrbitTime * 0.45) * 1.9;
    this.camera.position.set(swayX, 3.65, 6.9);
    this.camera.lookAt(0, 1.6, -16);
  }

  _updateGameOver(dt) {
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
    this.env.update(dt * 0.25, this.playerZ);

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
