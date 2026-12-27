import { CONFIG } from './config.js';

const RING_CIRCUMFERENCE = 94.25; // 2 * PI * 15

export class UIManager {
  constructor(callbacks) {
    this.callbacks = callbacks;

    this.hud = document.getElementById('hud');
    this.hudScore = document.getElementById('hud-score');
    this.hudDistance = document.getElementById('hud-distance');
    this.hudMultiplier = document.getElementById('hud-multiplier');
    this.hudZone = document.getElementById('hud-zone');
    this.hudCoins = document.getElementById('hud-coins');
    this.speedLines = document.getElementById('speed-lines');

    this.powerupHud = document.getElementById('powerup-hud');
    this.puMagnet = document.getElementById('pu-magnet');
    this.puMagnetFill = document.getElementById('pu-magnet-fill');
    this.puMagnetRing = document.getElementById('pu-magnet-ring');
    this.puShield = document.getElementById('pu-shield');
    this.puShieldFill = document.getElementById('pu-shield-fill');
    this.puShieldRing = document.getElementById('pu-shield-ring');

    this.overlayMenu = document.getElementById('overlay-menu');
    this.overlayPause = document.getElementById('overlay-pause');
    this.overlayGameOver = document.getElementById('overlay-gameover');

    this.menuBest = document.getElementById('menu-best');
    this.menuTotalCoins = document.getElementById('menu-total-coins');
    this.btnStart = document.getElementById('btn-start');
    this.loadingBox = document.getElementById('loading-box');
    this.loadingLabel = document.getElementById('loading-label');
    this.loadingFill = document.getElementById('loading-fill');

    this.goScore = document.getElementById('go-score');
    this.goBest = document.getElementById('go-best');
    this.goDistance = document.getElementById('go-distance');
    this.goCoins = document.getElementById('go-coins');
    this.newBestBanner = document.getElementById('new-best-banner');

    this.hitFlash = document.getElementById('hit-flash');
    this.shieldFlash = document.getElementById('shield-flash');
    this.stumbleVignette = document.getElementById('stumble-vignette');
    this.bonusPop = document.getElementById('bonus-pop');
    this.toast = document.getElementById('toast');
    this.laneWarnings = Array.from(document.querySelectorAll('.lane-warn'));

    this.iconSoundOn = document.getElementById('icon-sound-on');
    this.iconSoundOff = document.getElementById('icon-sound-off');

    this.toastTimeout = null;
    this.bonusTimeout = null;
    this.highScore = this._loadNumber(CONFIG.STORAGE_KEY);
    this.totalCoins = this._loadNumber(CONFIG.COINS_STORAGE_KEY);
    this.menuBest.textContent = this.highScore.toLocaleString();
    if (this.menuTotalCoins) {
      this.menuTotalCoins.textContent = this.totalCoins.toLocaleString();
    }

    this._bindEvents();
  }

  _bindEvents() {
    this.btnStart.addEventListener('click', () => {
      if (!this.btnStart.disabled) this.callbacks.onStart?.();
    });
    document.getElementById('btn-pause').addEventListener('click', () => this.callbacks.onPause?.());
    document.getElementById('btn-resume').addEventListener('click', () => this.callbacks.onResume?.());
    document.getElementById('btn-restart').addEventListener('click', () => this.callbacks.onRestart?.());
    document.getElementById('btn-restart-pause').addEventListener('click', () => this.callbacks.onRestart?.());
    document.getElementById('btn-mute').addEventListener('click', () => this.callbacks.onToggleMute?.());
  }

  _loadNumber(key) {
    try {
      const val = parseInt(localStorage.getItem(key) || '0', 10);
      return Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  }

  _saveNumber(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // ignore storage errors
    }
  }

  setLoadingProgress(doneCount, totalCount) {
    const pct = Math.min(100, Math.round((doneCount / Math.max(1, totalCount)) * 100));
    if (this.loadingFill) this.loadingFill.style.width = `${pct}%`;
    if (this.loadingLabel) {
      this.loadingLabel.textContent =
        pct >= 100 ? 'READY!' : `LOADING 3D ASSETS… ${pct}%`;
    }
  }

  setAssetsReady() {
    if (this.loadingBox) this.loadingBox.classList.add('hidden');
    if (this.btnStart) {
      this.btnStart.disabled = false;
      this.btnStart.classList.remove('hidden');
    }
  }

  setMode(mode) {
    this.overlayMenu.classList.toggle('hidden', mode !== 'menu');
    this.overlayPause.classList.toggle('hidden', mode !== 'paused');
    this.overlayGameOver.classList.toggle('hidden', mode !== 'gameover');
    this.hud.classList.toggle('hidden', mode === 'menu');
    this.powerupHud.classList.toggle('hidden', mode !== 'playing');
    if (mode !== 'playing') {
      this.setLaneWarnings([false, false, false]);
      this.speedLines.style.opacity = '0';
    }
  }

  setMuted(muted) {
    this.iconSoundOn.classList.toggle('hidden', muted);
    this.iconSoundOff.classList.toggle('hidden', !muted);
  }

  setZoneName(name) {
    if (this.hudZone) {
      this.hudZone.textContent = name;
    }
  }

  updateSpeedLines(speedRatio) {
    const opacity = speedRatio > 0.35 ? Math.min(0.6, (speedRatio - 0.35) * 0.92) : 0;
    this.speedLines.style.opacity = opacity.toFixed(2);
    if (opacity > 0.01) {
      const scale = 1.0 + Math.sin(performance.now() * 0.018) * 0.025;
      this.speedLines.style.transform = `scale(${scale.toFixed(3)})`;
    }
  }

  updateHUD({ score, distance, coins, multiplier, magnetTimer, shieldTimer, stumbleTimer }) {
    this.hudScore.textContent = Math.floor(score).toLocaleString();
    this.hudDistance.textContent = Math.floor(distance).toLocaleString();
    this.hudCoins.textContent = String(coins);
    this.hudMultiplier.textContent = `x${multiplier}`;

    const showMagnet = magnetTimer > 0;
    const showShield = shieldTimer > 0;
    this.puMagnet.classList.toggle('hidden', !showMagnet);
    this.puShield.classList.toggle('hidden', !showShield);
    if (showMagnet) {
      const pct = Math.max(0, Math.min(1, magnetTimer / CONFIG.MAGNET_DURATION));
      this.puMagnetFill.style.transform = `scaleX(${pct})`;
      this.puMagnetRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - pct));
    }
    if (showShield) {
      const pct = Math.max(0, Math.min(1, shieldTimer / CONFIG.SHIELD_DURATION));
      this.puShieldFill.style.transform = `scaleX(${pct})`;
      this.puShieldRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - pct));
    }

    this.stumbleVignette.classList.toggle('active', stumbleTimer > 0);
  }

  setLaneWarnings(flags) {
    for (let i = 0; i < this.laneWarnings.length; i++) {
      this.laneWarnings[i].classList.toggle('visible', Boolean(flags[i]));
    }
  }

  flashHit() {
    this.hitFlash.style.opacity = '1';
    setTimeout(() => {
      this.hitFlash.style.opacity = '0';
    }, 140);
  }

  flashShield() {
    this.shieldFlash.style.opacity = '1';
    setTimeout(() => {
      this.shieldFlash.style.opacity = '0';
    }, 180);
  }

  showBonusPop(text) {
    this.bonusPop.textContent = text;
    this.bonusPop.classList.remove('hidden');
    this.bonusPop.style.animation = 'none';
    void this.bonusPop.offsetWidth;
    this.bonusPop.style.animation = '';
    if (this.bonusTimeout) clearTimeout(this.bonusTimeout);
    this.bonusTimeout = setTimeout(() => {
      this.bonusPop.classList.add('hidden');
    }, 950);
  }

  showToast(message) {
    this.toast.textContent = message;
    this.toast.classList.remove('hidden');
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toast.classList.add('hidden');
    }, 1250);
  }

  showGameOver({ score, distance, coins }) {
    const finalScore = Math.floor(score);
    const isNewBest = finalScore > this.highScore;
    if (isNewBest) {
      this.highScore = finalScore;
      this._saveNumber(CONFIG.STORAGE_KEY, finalScore);
    }

    // Persist cumulative total coins earned across runs
    if (coins > 0) {
      this.totalCoins += coins;
      this._saveNumber(CONFIG.COINS_STORAGE_KEY, this.totalCoins);
    }

    this.menuBest.textContent = this.highScore.toLocaleString();
    if (this.menuTotalCoins) {
      this.menuTotalCoins.textContent = this.totalCoins.toLocaleString();
    }
    this.goScore.textContent = finalScore.toLocaleString();
    this.goBest.textContent = this.highScore.toLocaleString();
    this.goDistance.textContent = `${Math.floor(distance).toLocaleString()}m`;
    this.goCoins.textContent = String(coins);
    this.newBestBanner.classList.toggle('hidden', !isNewBest);
    this.setMode('gameover');
  }
}
