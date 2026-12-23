// 程序化音频：全部用 WebAudio 合成，无外部音频资源
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null; this.sfxBus = null; this.musicBus = null;
    this.enabled = false;
    this.volume = 0.7;
    this.musicOn = true;
    this._noise = null;
    this._musicTimer = 0;
    this._step = 0;
    this._bpm = 126;
    this._nextNoteTime = 0;
    this._started = false;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.85; this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.32; this.musicBus.connect(this.master);
      // 白噪声缓冲
      const len = this.ctx.sampleRate * 1.0;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
      this.enabled = true;
      this._nextNoteTime = this.ctx.currentTime + 0.1;
    } catch (e) { this.enabled = false; }
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  tone({ f = 440, f2 = null, dur = 0.15, type = 'sine', vol = 0.25, attack = 0.005, delay = 0, bus = null, curve = 'exp' }) {
    if (!this.enabled) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2 !== null) {
      if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
      else o.frequency.linearRampToValueAtTime(f2, t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(bus || this.sfxBus);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  noise({ dur = 0.15, vol = 0.2, freq = 1200, q = 0.8, type = 'bandpass', delay = 0, f2 = null, bus = null }) {
    if (!this.enabled) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = this._noise;
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(freq, t0); flt.Q.value = q;
    if (f2 !== null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(bus || this.sfxBus);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  sfx(name, opt = {}) {
    if (!this.enabled) return;
    // 同名音效 45ms 内只播一次，总并发声部上限（低端机音频线程也很吃紧）
    const now = this.ctx.currentTime;
    this._last = this._last || {};
    if (this._last[name] !== undefined && now - this._last[name] < 0.045) return;
    this._last[name] = now;
    this._voices = (this._voices || []).filter((t) => t > now);
    if (this._voices.length >= (this.maxVoices || 14)) return;
    this._voices.push(now + 0.3);
    if (this.lite && (name === 'hit' || name === 'punch')) { this.tone({ f: (name === 'hit' ? 520 : 170) * (opt.pitch || 1), f2: 80, dur: 0.08, type: 'triangle', vol: 0.22 }); return; }
    const p = opt.pitch || 1;
    switch (name) {
      case 'punch': this.noise({ dur: 0.09, vol: 0.22, freq: 900 * p, q: 1.2, f2: 300 }); this.tone({ f: 170 * p, f2: 70, dur: 0.1, type: 'triangle', vol: 0.28 }); break;
      case 'punchHeavy': this.noise({ dur: 0.18, vol: 0.3, freq: 600 * p, q: 0.9, f2: 120 }); this.tone({ f: 130 * p, f2: 40, dur: 0.22, type: 'sawtooth', vol: 0.26 }); break;
      case 'hit': this.noise({ dur: 0.07, vol: 0.2, freq: 2400, q: 0.9, type: 'highpass' }); this.tone({ f: 620 * p, f2: 260, dur: 0.08, type: 'square', vol: 0.1 }); break;
      case 'hitHeavy': this.noise({ dur: 0.2, vol: 0.34, freq: 1400, q: 0.6, f2: 100 }); this.tone({ f: 220, f2: 50, dur: 0.25, type: 'sawtooth', vol: 0.22 }); break;
      case 'jump': this.tone({ f: 320 * p, f2: 640 * p, dur: 0.16, type: 'sine', vol: 0.18 }); break;
      case 'land': this.noise({ dur: 0.12, vol: 0.16, freq: 220, q: 0.7, type: 'lowpass' }); break;
      case 'dash': this.noise({ dur: 0.22, vol: 0.2, freq: 500, q: 0.7, f2: 2800, type: 'bandpass' }); break;
      case 'dodge': this.tone({ f: 700, f2: 1200, dur: 0.12, type: 'sine', vol: 0.12 }); this.noise({ dur: 0.14, vol: 0.1, freq: 1800, q: 1 }); break;
      case 'shoot': this.tone({ f: 220, f2: 90, dur: 0.22, type: 'square', vol: 0.2 }); this.noise({ dur: 0.2, vol: 0.24, freq: 800, q: 0.8, f2: 200 }); break;
      case 'pickup': [0, 0.07, 0.14, 0.21].forEach((d, i) => this.tone({ f: [523, 659, 784, 1047][i], dur: 0.3, type: 'triangle', vol: 0.22, delay: d })); break;
      case 'unlock': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone({ f, dur: 0.4, type: 'sine', vol: 0.2, delay: i * 0.09 })); break;
      case 'hurt': this.tone({ f: 240, f2: 90, dur: 0.22, type: 'sawtooth', vol: 0.24 }); this.noise({ dur: 0.15, vol: 0.18, freq: 500, q: 1 }); break;
      case 'enemyDie': this.noise({ dur: 0.3, vol: 0.26, freq: 1200, q: 0.5, f2: 100 }); this.tone({ f: 400, f2: 60, dur: 0.3, type: 'sawtooth', vol: 0.16 }); break;
      case 'explode': this.noise({ dur: 0.5, vol: 0.4, freq: 600, q: 0.4, f2: 60 }); this.tone({ f: 100, f2: 30, dur: 0.5, type: 'triangle', vol: 0.35 }); break;
      case 'heal': [392, 523, 659].forEach((f, i) => this.tone({ f, dur: 0.25, type: 'sine', vol: 0.18, delay: i * 0.08 })); break;
      case 'shrink': this.tone({ f: 1200, f2: 200, dur: 0.4, type: 'sine', vol: 0.2 }); break;
      case 'slow': this.tone({ f: 300, f2: 80, dur: 0.8, type: 'sine', vol: 0.22 }); break;
      case 'rank': this.tone({ f: 880 * p, f2: 1320 * p, dur: 0.14, type: 'triangle', vol: 0.16 }); break;
      case 'click': this.tone({ f: 660, dur: 0.06, type: 'square', vol: 0.08 }); break;
      case 'roar': this.tone({ f: 110, f2: 55, dur: 0.9, type: 'sawtooth', vol: 0.34 }); this.noise({ dur: 0.9, vol: 0.22, freq: 300, q: 0.5 }); break;
      case 'complete': [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone({ f, dur: 0.6, type: 'triangle', vol: 0.2, delay: i * 0.13 })); break;
      case 'perfect': this.tone({ f: 900, f2: 1800, dur: 0.3, type: 'sine', vol: 0.2 }); break;
      default: break;
    }
  }

  // 原创轻快 BGM：五声音阶旋律 + 低音 + 轻鼓点
  update(dt) {
    if (!this.enabled || !this.musicOn) return;
    const c = this.ctx;
    const spb = 60 / this._bpm / 2; // 八分音符
    if (this._nextNoteTime < c.currentTime - 0.5) this._nextNoteTime = c.currentTime + 0.05;
    let guard = 0;
    while (this._nextNoteTime < c.currentTime + 0.18 && guard++ < 6) {
      this._scheduleStep(this._step, this._nextNoteTime);
      this._step = (this._step + 1) % 32;
      this._nextNoteTime += spb;
    }
  }

  _scheduleStep(step, t) {
    const c = this.ctx, spb = 60 / this._bpm / 2;
    // 旋律（C 大调五声，原创）
    const mel = [72, 76, 79, 76, 74, 72, 69, 72, 72, 76, 79, 81, 79, 76, 74, 76, 77, 81, 84, 81, 79, 77, 74, 77, 76, 74, 72, 69, 72, 74, 76, 72];
    const midi = mel[step % mel.length];
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    if (step % 2 === 0 || step % 8 === 3) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + spb * 1.7);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + spb * 1.8);
    }
    // 低音
    const bass = [48, 48, 45, 45, 41, 41, 43, 43][Math.floor(step / 4) % 8];
    if (step % 4 === 0 || step % 8 === 6) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = 440 * Math.pow(2, (bass - 69) / 12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + spb * 3.2);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + spb * 3.3);
    }
    // 鼓点
    if (step % 4 === 0) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.15);
    }
    if (step % 4 === 2) {
      const src = c.createBufferSource(); src.buffer = this._noise;
      const flt = c.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 6000;
      const g = c.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(flt); flt.connect(g); g.connect(this.musicBus); src.start(t); src.stop(t + 0.06);
    }
  }
}
