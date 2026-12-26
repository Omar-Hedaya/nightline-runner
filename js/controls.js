// Mobile-first full-screen swipe gesture controller + keyboard fallback

export class InputController {
  constructor(targetEl, handlers) {
    this.targetEl = targetEl;
    this.handlers = handlers; // { onLeft, onRight, onJump, onSlide, onPause, onMute }

    this.startX = 0;
    this.startY = 0;
    this.tracking = false;
    this.triggered = false;
    this.threshold = 28; // responsive Android swipe threshold in CSS px

    this._onTouchStart = this._onTouchStart.bind(this);
    this._onTouchMove = this._onTouchMove.bind(this);
    this._onTouchEnd = this._onTouchEnd.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);

    targetEl.addEventListener('touchstart', this._onTouchStart, { passive: true });
    targetEl.addEventListener('touchmove', this._onTouchMove, { passive: false });
    targetEl.addEventListener('touchend', this._onTouchEnd, { passive: true });
    targetEl.addEventListener('touchcancel', this._onTouchEnd, { passive: true });
    window.addEventListener('keydown', this._onKeyDown);
  }

  _onTouchStart(e) {
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    this.startX = t.clientX;
    this.startY = t.clientY;
    this.tracking = true;
    this.triggered = false;
  }

  _onTouchMove(e) {
    if (!this.tracking || this.triggered || e.touches.length === 0) return;
    const t = e.touches[0];
    const dx = t.clientX - this.startX;
    const dy = t.clientY - this.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= this.threshold) {
      e.preventDefault();
      this.triggered = true;
      if (absX > absY) {
        if (dx > 0) this.handlers.onRight?.();
        else this.handlers.onLeft?.();
      } else {
        if (dy < 0) this.handlers.onJump?.();
        else this.handlers.onSlide?.();
      }
    }
  }

  _onTouchEnd() {
    this.tracking = false;
    this.triggered = false;
  }

  _onKeyDown(e) {
    if (e.repeat) return;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        this.handlers.onLeft?.();
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        this.handlers.onRight?.();
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        e.preventDefault();
        this.handlers.onJump?.();
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        this.handlers.onSlide?.();
        break;
      case 'KeyP':
      case 'Escape':
        e.preventDefault();
        this.handlers.onPause?.();
        break;
      case 'KeyM':
        e.preventDefault();
        this.handlers.onMute?.();
        break;
    }
  }
}
