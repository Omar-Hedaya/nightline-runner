import { CONFIG } from './config.js';

export class UIManager {
  constructor(callbacks) {
    this.callbacks = callbacks;

    this.hud = document.getElementById('hud');
    this.hudScore = document.getElementById('hud-score');
    this.hudDistance = document.getElementById('hud-distance');
    this.hudMultiplier = document.getElementById('hud-multiplier');
    this.hudCoins = document.getElementById('hud-coins');

    this.powerupHud = document.getElementById('powerup-hud');
    this.puMagnet = document.getElementById('pu-magnet');
    this.puMagnetFill = document.getElementById('pu-magnet-fill');
    this.puShield = document.getElementById('pu-shield');
    this.puShieldFill = document.getElementById('pu-shield-fill');

    this.overlayMenu = document.getElementById('overlay-menu');
    this.overlayPause = document.getElementById('overlay-pause');
    this.overlayGameOver = document.getElementById('overlay-gameover');

    this.menuBest = document.getElementById('menu-best');
    this.goScore = document.getElementById('go-score');
    this.goBest = document.getElementById('go-best');
    this.goDistance = document.getElementById('go-distance');
    this.goCoins = document.getElementById('go-coins');
    this.newBestBanner = document.getElementById('new-best-banner');

    this.hitFlash = document.getElementById('hit-flash');
    this.shieldFlash = document.getElementById('shield-flash');
    this.stumbleVignette = document.getElementById('stumble-vignette');
    this.toast = document.getElementById('toast');
    this.laneWarnings = Array.from(document.querySelectorAll('.lane-warn'));

    this.iconSoundOn = document.getElementById('icon-sound-on');
    this.iconSoundOff = document.getElementById('icon-sound-off');

    this.toastTimeout = null;
    this.highScore = this._loadHighScore();
    this.menuBest.textContent = this.highScore.toLocaleString();

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-start').addEventListener('click', () => this.callbacks.onStart?.());
    document.getElementById('btn-pause').addEventListener('click', () => this.callbacks.onPause?.());
    document.getElementById('btn-resume').addEventListener('click', () => this.callbacks.onResume?.());
    document.getElementById('btn-restart').addEventListener('click', () => this.callbacks.onRestart?.());
    document.getElementById('btn-restart-pause').addEventListener('click', () => this.callbacks.onRestart?.());
    document.getElementById('btn-mute').addEventListener('click', () => this.callbacks.onToggleMute?.());
  }

  _loadHighScore() {
    try {
      const val = parseInt(localStorage.getItem(CONFIG.STORAGE_KEY) || '0', 10);
      return Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(score) {
    try {
      localStorage.setItem(CONFIG.STORAGE_KEY, String(score));
    } catch {
      // ignore storage quota/privacy errors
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
    }
  }

  setMuted(muted) {
    this.iconSoundOn.classList.toggle('hidden', muted);
    this.iconSoundOff.classList.toggle('hidden', !muted);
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
      this.puMagnetFill.style.transform = `scaleX(${Math.max(0, magnetTimer / CONFIG.MAGNET_DURATION)})`;
    }
    if (showShield) {
      this.puShieldFill.style.transform = `scaleX(${Math.max(0, shieldTimer / CONFIG.SHIELD_DURATION)})`;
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

  showToast(message) {
    this.toast.textContent = message;
    this.toast.classList.remove('hidden');
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toast.classList.add('hidden');
    }, 1150);
  }

  showGameOver({ score, distance, coins }) {
    const finalScore = Math.floor(score);
    const isNewBest = finalScore > this.highScore;
    if (isNewBest) {
      this.highScore = finalScore;
      this._saveHighScore(finalScore);
    }
    this.menuBest.textContent = this.highScore.toLocaleString();
    this.goScore.textContent = finalScore.toLocaleString();
    this.goBest.textContent = this.highScore.toLocaleString();
    this.goDistance.textContent = `${Math.floor(distance).toLocaleString()}m`;
    this.goCoins.textContent = String(coins);
    this.newBestBanner.classList.toggle('hidden', !isNewBest);
    this.setMode('gameover');
  }
}
