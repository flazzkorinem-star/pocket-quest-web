// 输入：键盘 / 鼠标（指针锁定）/ 触屏虚拟摇杆 / 手柄
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();      // 本帧刚按下
    this.released = new Set();
    this.lookX = 0; this.lookY = 0; // 本帧镜头增量（像素）
    this.pointerLocked = false;
    this.enabled = true;
    this.mouseDown = false;
    this.lookSensitivity = 1.0;
    // 触屏
    this.joy = { active: false, id: -1, x: 0, y: 0, ox: 0, oy: 0, dx: 0, dy: 0 };
    this.virtual = { held: {}, pressed: {} };
    this.touchLook = { id: -1, lx: 0, ly: 0 };
    this.isTouch = false;
    this._bind();
  }

  _bind() {
    const kd = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
    };
    const ku = (e) => { this.keys.delete(e.code); this.released.add(e.code); };
    window.addEventListener('keydown', kd, { passive: false });
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.pressed.add('Mouse0'); this.mouseDown = true; }
      if (e.button === 2) { this.pressed.add('Mouse2'); }
      if (!this.isTouch && this.enabled && !this.pointerLocked && this.onCanvasClick) this.onCanvasClick();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.pointerLocked) { this.lookX += e.movementX; this.lookY += e.movementY; }
      else if (this.mouseDown) { this.lookX += e.movementX * 0.8; this.lookY += e.movementY * 0.8; }
    });
    window.addEventListener('wheel', (e) => { this.wheel = (this.wheel || 0) + Math.sign(e.deltaY); }, { passive: true });

    // 触屏：左半屏摇杆，右半屏拖拽镜头
    const stage = document.querySelector('#touch-layer') || this.canvas;
    this.touchEl = stage;
    stage.addEventListener('touchstart', (e) => this._touchStart(e), { passive: false });
    stage.addEventListener('touchmove', (e) => this._touchMove(e), { passive: false });
    stage.addEventListener('touchend', (e) => this._touchEnd(e), { passive: false });
    stage.addEventListener('touchcancel', (e) => this._touchEnd(e), { passive: false });
  }

  _touchStart(e) {
    if (!this.enabled) return;
    this.isTouch = true;
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.45 && !this.joy.active) {
        this.joy.active = true; this.joy.id = t.identifier;
        this.joy.ox = t.clientX; this.joy.oy = t.clientY; this.joy.x = t.clientX; this.joy.y = t.clientY;
        this.joy.dx = 0; this.joy.dy = 0;
        if (this.onJoyMove) this.onJoyMove(0, 0, true, t.clientX, t.clientY);
      } else if (this.touchLook.id === -1) {
        this.touchLook.id = t.identifier; this.touchLook.lx = t.clientX; this.touchLook.ly = t.clientY;
      }
    }
  }
  _touchMove(e) {
    if (!this.enabled) return;
    for (const t of e.changedTouches) {
      if (this.joy.active && t.identifier === this.joy.id) {
        const maxR = 54;
        let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
        const len = Math.hypot(dx, dy);
        if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
        this.joy.dx = dx / maxR; this.joy.dy = dy / maxR;
        if (this.onJoyMove) this.onJoyMove(this.joy.dx, this.joy.dy, true, this.joy.ox + dx, this.joy.oy + dy);
      } else if (t.identifier === this.touchLook.id) {
        this.lookX += (t.clientX - this.touchLook.lx) * 1.35;
        this.lookY += (t.clientY - this.touchLook.ly) * 1.35;
        this.touchLook.lx = t.clientX; this.touchLook.ly = t.clientY;
      }
    }
  }
  _touchEnd(e) {
    for (const t of e.changedTouches) {
      if (this.joy.active && t.identifier === this.joy.id) {
        this.joy.active = false; this.joy.id = -1; this.joy.dx = 0; this.joy.dy = 0;
        if (this.onJoyMove) this.onJoyMove(0, 0, false, 0, 0);
      }
      if (t.identifier === this.touchLook.id) this.touchLook.id = -1;
    }
  }

  // 触屏按钮调用
  virtualPress(action) {
    this.virtual.pressed[action] = true;
    this.virtual.held[action] = true;
  }
  virtualRelease(action) { this.virtual.held[action] = false; }

  // 每帧开头调用：把虚拟按键并入 pressed
  beginFrame() {
    for (const k in this.virtual.pressed) if (this.virtual.pressed[k]) { this.pressed.add('V:' + k); this.virtual.pressed[k] = false; }
    this._gp = null;
    if (navigator.getGamepads) { try { const pads = navigator.getGamepads(); for (const p of pads) if (p && p.connected) { this._gp = p; break; } } catch (e) { /* ignore */ } }
  }
  endFrame() {
    this.pressed.clear(); this.released.clear();
    this.lookX = 0; this.lookY = 0; this.wheel = 0;
  }

  down(...codes) { return codes.some((c) => this.keys.has(c) || this.virtual.held[c]); }
  hit(...codes) { return codes.some((c) => this.pressed.has(c) || this.pressed.has('V:' + c)); }

  // 移动轴（x 右，y 前）
  moveAxis() {
    let x = 0, y = 0;
    if (this.down('KeyW', 'ArrowUp')) y += 1;
    if (this.down('KeyS', 'ArrowDown')) y -= 1;
    if (this.down('KeyD', 'ArrowRight')) x += 1;
    if (this.down('KeyA', 'ArrowLeft')) x -= 1;
    if (this.joy.active) { x += this.joy.dx; y -= this.joy.dy; }
    // 手柄
    const gp = this._gamepad();
    if (gp) {
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.abs(ax) > 0.15) x += ax;
      if (Math.abs(ay) > 0.15) y -= ay;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  lookDelta() {
    let x = this.lookX, y = this.lookY;
    const gp = this._gamepad();
    if (gp) { x += (gp.axes[2] || 0) * 14; y += (gp.axes[3] || 0) * 10; }
    return { x, y };
  }

  _gamepad() {
    if (this._gp !== undefined) return this._gp;
    if (!navigator.getGamepads) return null;
    try {
      const pads = navigator.getGamepads();
      for (const p of pads) if (p && p.connected) return p;
    } catch (e) { /* ignore */ }
    return null;
  }

  gamepadAction() {
    const gp = this._gamepad();
    if (!gp) return null;
    const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    if (b(0)) return 'jump';
    if (b(2)) return 'attack';
    if (b(3)) return 'heavy';
    if (b(1)) return 'dodge';
    if (b(4)) return 'shoot';
    if (b(5)) return 'shrink';
    if (b(6)) return 'slow';
    if (b(7)) return 'stealth';
    if (b(9)) return 'pause';
    return null;
  }
}
