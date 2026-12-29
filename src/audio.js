/**
 * 纯前端 Web Audio 合成音效引擎
 * 包含：拆封铃音、烟花升空/绽放/噼啪声、温暖五声音阶八音盒背景旋律
 * 零外部音频资源依赖
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmPlaying = false;

    // 温暖的中国五声音阶八音盒旋律（C5 D5 E5 G5 A5 C6 D6 E6）
    this.melody = [
      { note: 659.25, dur: 0.72, bass: 261.63 }, // E5 / C4
      { note: 587.33, dur: 0.72, bass: null },   // D5
      { note: 523.25, dur: 0.72, bass: 329.63 }, // C5 / E4
      { note: 783.99, dur: 0.72, bass: null },   // G5
      { note: 880.0,  dur: 0.72, bass: 220.0 },  // A5 / A3
      { note: 783.99, dur: 0.72, bass: null },   // G5
      { note: 659.25, dur: 1.44, bass: 261.63 }, // E5 / C4

      { note: 523.25, dur: 0.72, bass: 196.0 },  // C5 / G3
      { note: 587.33, dur: 0.72, bass: null },   // D5
      { note: 659.25, dur: 0.72, bass: 261.63 }, // E5 / C4
      { note: 783.99, dur: 0.72, bass: null },   // G5
      { note: 1046.5, dur: 0.72, bass: 293.66 }, // C6 / D4
      { note: 880.0,  dur: 0.72, bass: null },   // A5
      { note: 783.99, dur: 1.44, bass: 196.0 },  // G5 / G3

      { note: 880.0,  dur: 0.72, bass: 174.61 }, // A5 / F3
      { note: 1046.5, dur: 0.72, bass: null },   // C6
      { note: 880.0,  dur: 0.72, bass: 220.0 },  // A5 / A3
      { note: 783.99, dur: 0.72, bass: null },   // G5
      { note: 659.25, dur: 0.72, bass: 261.63 }, // E5 / C4
      { note: 587.33, dur: 0.72, bass: null },   // D5
      { note: 523.25, dur: 1.44, bass: 196.0 },  // C5 / G3

      { note: 587.33, dur: 0.72, bass: 220.0 },  // D5 / A3
      { note: 659.25, dur: 0.72, bass: null },   // E5
      { note: 783.99, dur: 0.72, bass: 196.0 },  // G5 / G3
      { note: 659.25, dur: 0.72, bass: null },   // E5
      { note: 587.33, dur: 0.72, bass: 220.0 },  // D5 / A3
      { note: 523.25, dur: 0.72, bass: null },   // C5
      { note: 523.25, dur: 1.6,  bass: 261.63 }, // C5 / C4
    ];
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(2.0);
    }
    return this.ctx;
  }

  createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  async unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // 浏览器策略阻止时静默忽略
      }
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.04);
    }
  }

  createPanner(pan = 0) {
    if (!this.ctx) return this.compressor;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(this.compressor);
      return panner;
    }
    return this.compressor;
  }

  playUnwrap() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3400, start);
      filter.frequency.exponentialRampToValueAtTime(900, start + 1.4);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.55);

      const overGain = ctx.createGain();
      overGain.gain.value = 0.22;

      osc.connect(filter);
      overtone.connect(overGain);
      overGain.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + 1.65);
      overtone.stop(start + 1.65);
    });
  }

  playLaunch(pan = 0) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const dest = this.createPanner(pan);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 4.2;
    filter.frequency.setValueAtTime(520 + Math.random() * 140, now);
    filter.frequency.exponentialRampToValueAtTime(1950 + Math.random() * 350, now + 0.42);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(now, Math.random() * 0.5, 0.52);
  }

  playBurst(type = 0, pan = 0) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const dest = this.createPanner(pan);

    // 1. 低频浑厚礼花爆鸣
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    const baseFreq = type === 1 ? 82 : 98;
    boom.frequency.setValueAtTime(baseFreq + Math.random() * 16, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.36);

    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.linearRampToValueAtTime(0.18, now + 0.012);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    boom.connect(boomGain);
    boomGain.connect(dest);
    boom.start(now);
    boom.stop(now + 0.48);

    // 2. 绽放扩散气浪声
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuffer;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.setValueAtTime(type === 1 ? 1400 : 2100, now);
    airFilter.frequency.exponentialRampToValueAtTime(240, now + 0.95);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.0001, now);
    airGain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    airGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);

    air.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(dest);
    air.start(now, Math.random() * 0.6, 1.05);

    // 3. 尾韵星星点点的轻柔噼啪
    const crackleCount = type === 1 ? 6 : 4;
    for (let i = 0; i < crackleCount; i++) {
      const t = now + 0.14 + Math.random() * 0.62;
      const crack = ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2800 + Math.random() * 2000, t);

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.linearRampToValueAtTime(0.028 + Math.random() * 0.018, t + 0.004);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      crack.connect(hp);
      hp.connect(cg);
      cg.connect(dest);
      crack.start(t, Math.random() * 1.2, 0.065);
    }
  }

  startBgm() {
    if (this.bgmPlaying) return;
    this.bgmPlaying = true;
    this.scheduleNextNote();
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  scheduleNextNote() {
    if (!this.bgmPlaying) return;
    const item = this.melody[this.bgmStep];
    this.bgmStep = (this.bgmStep + 1) % this.melody.length;

    if (!this.muted && this.ctx && this.ctx.state === 'running') {
      this.playMusicBoxNote(item.note, item.dur, 0.075);
      if (item.bass) {
        this.playWarmPadNote(item.bass, item.dur * 2.3, 0.036);
      }
    }

    const delayMs = item.dur * 1000;
    this.bgmTimer = window.setTimeout(() => this.scheduleNextNote(), delayMs);
  }

  playMusicBoxNote(freq, dur, volume) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const bell = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const bellGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(freq * 2, now);
    bellGain.gain.value = 0.14;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(700, now + dur * 2.1);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 2.2);

    osc.connect(filter);
    bell.connect(bellGain);
    bellGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);

    osc.start(now);
    bell.start(now);
    osc.stop(now + dur * 2.35);
    bell.stop(now + dur * 2.35);
  }

  playWarmPadNote(freq, dur, volume) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.value = 520;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);

    osc.start(now);
    osc.stop(now + dur + 0.1);
  }
}
