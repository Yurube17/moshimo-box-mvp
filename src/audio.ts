// Pure WebAudio API procedural SFX + multi-scene looping BGM (zero external audio files)

export type BgmScene = "none" | "title" | "game" | "rush" | "result_win" | "result_lose";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.45;

  // BGM sequencer state
  private bgmTimer = 0;
  private bgmScene: BgmScene = "none";
  private bgmStep = 0;
  private backgroundPaused = false;

  constructor() {
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.pauseForBackground();
        } else {
          this.resumeFromBackground();
        }
      });
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => this.pauseForBackground());
      window.addEventListener("blur", () => this.pauseForBackground());
      window.addEventListener("pageshow", () => {
        if (!document.hidden) this.resumeFromBackground();
      });
      window.addEventListener("focus", () => {
        if (!document.hidden) this.resumeFromBackground();
      });
    }
  }

  public pauseForBackground(): void {
    this.backgroundPaused = true;
    window.clearTimeout(this.bgmTimer);
    this.bgmTimer = 0;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
    if (this.ctx && this.ctx.state === "running") {
      void this.ctx.suspend();
    }
  }

  public resumeFromBackground(): void {
    if (!this.backgroundPaused) return;
    this.backgroundPaused = false;
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(
          this.muted ? 0 : this.volume,
          this.ctx.currentTime,
          0.02
        );
      }
    }
    if (this.bgmScene !== "none" && this.bgmTimer === 0) {
      this.scheduleNextBgmTick();
    }
  }

  public unlock(): void {
    if (typeof document !== "undefined" && !document.hidden && this.backgroundPaused) {
      this.resumeFromBackground();
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.3;
      this.bgmGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    if (this.bgmScene !== "none" && this.bgmTimer === 0) {
      this.scheduleNextBgmTick();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const targetGain = this.muted || this.backgroundPaused ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.015);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setBgmScene(scene: BgmScene): void {
    if (this.bgmScene === scene) return;
    this.bgmScene = scene;
    window.clearTimeout(this.bgmTimer);
    this.bgmTimer = 0;
    if (scene === "none") return;
    this.bgmStep = 0;
    this.scheduleNextBgmTick();
  }

  public stopBgm(): void {
    this.setBgmScene("none");
  }

  private scheduleNextBgmTick(): void {
    if (this.bgmScene === "none" || this.backgroundPaused) return;
    const bpmMap: Record<Exclude<BgmScene, "none">, number> = {
      title: 112,
      game: 132,
      rush: 156,
      result_win: 122,
      result_lose: 102,
    };
    const bpm = bpmMap[this.bgmScene];
    const stepMs = Math.round((60 / bpm / 2) * 1000); // 8th-note grid

    if (this.ready() && this.ctx && this.bgmGain) {
      this.playBgmStep(this.bgmScene, this.bgmStep);
    }
    this.bgmStep = (this.bgmStep + 1) % 16;
    this.bgmTimer = window.setTimeout(() => this.scheduleNextBgmTick(), stepMs);
  }

  private playBgmStep(scene: Exclude<BgmScene, "none">, step: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;

    if (scene === "title") {
      // Crisp newsroom printing-press ragtime/march loop
      const bass = [130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0, 164.81, 0, 196.0, 0, 146.83, 0, 130.81, 0];
      const lead = [523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 0, 440.0, 0, 523.25, 587.33, 659.25, 0, 587.33, 0];
      this.tone(bass[step], "triangle", 0.24, 0.18, 480);
      this.tone(lead[step], "triangle", 0.14, 0.14, 1400);
      if (step % 4 === 0) this.kick(now, 0.16);
      if (step % 2 === 1) this.hat(now, 0.045);
      return;
    }

    if (scene === "result_win") {
      // Bright celebratory newspaper-extra victory loop
      const bass = [196.0, 0, 246.94, 0, 261.63, 0, 293.66, 0, 196.0, 0, 246.94, 0, 293.66, 261.63, 246.94, 0];
      const lead = [783.99, 0, 659.25, 783.99, 880.0, 0, 783.99, 0, 987.77, 0, 880.0, 783.99, 659.25, 783.99, 1046.5, 0];
      this.tone(bass[step], "triangle", 0.24, 0.17, 560);
      this.tone(lead[step], "triangle", 0.15, 0.15, 1600);
      if (step % 4 === 0) this.kick(now, 0.18);
      if (step % 4 === 2) this.hat(now, 0.08);
      return;
    }

    if (scene === "result_lose") {
      // Slightly wry, mellow breaking-news aftermath loop
      const bass = [146.83, 0, 0, 130.81, 116.54, 0, 0, 110.0, 146.83, 0, 0, 130.81, 110.0, 0, 98.0, 0];
      const lead = [440.0, 0, 392.0, 0, 349.23, 0, 329.63, 0, 293.66, 0, 329.63, 0, 349.23, 329.63, 293.66, 0];
      this.tone(bass[step], "triangle", 0.22, 0.24, 380);
      this.tone(lead[step], "sine", 0.14, 0.22, 900);
      if (step % 4 === 0) this.hat(now, 0.04);
      return;
    }

    // In-game driving theme (game / rush)
    const rush = scene === "rush";
    const bassNormal = [146.83, 0, 146.83, 174.61, 164.81, 0, 130.81, 146.83, 146.83, 0, 196.0, 174.61, 164.81, 146.83, 130.81, 110.0];
    const bassRush = [164.81, 164.81, 196.0, 164.81, 220.0, 0, 196.0, 174.61, 164.81, 164.81, 246.94, 220.0, 196.0, 174.61, 164.81, 146.83];
    const leadNormal = [587.33, 0, 0, 659.25, 698.46, 0, 587.33, 0, 880.0, 0, 783.99, 698.46, 659.25, 0, 523.25, 0];
    const leadRush = [659.25, 0, 783.99, 659.25, 880.0, 0, 783.99, 987.77, 1046.5, 0, 987.77, 880.0, 783.99, 0, 659.25, 783.99];

    this.tone((rush ? bassRush : bassNormal)[step], "triangle", 0.3, 0.16, rush ? 720 : 520);
    this.tone((rush ? leadRush : leadNormal)[step], "square", 0.085, 0.11, rush ? 1700 : 1250);
    if (step % 4 === 0 || (rush && step % 4 === 2)) this.kick(now, 0.26);
    if (step % 2 === 1 || rush) this.hat(now, step % 4 === 2 ? 0.11 : 0.055);
  }

  private tone(
    freq: number,
    type: OscillatorType,
    gainVal: number,
    dur: number,
    cutoff: number
  ): void {
    if (!freq || !this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter).connect(g).connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private kick(now: number, gainVal: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private hat(now: number, gainVal: number): void {
    if (!this.ctx || !this.bgmGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 5200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    src.connect(hp).connect(g).connect(this.bgmGain);
    src.start(now);
    src.stop(now + 0.045);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ready(): boolean {
    if (
      this.muted ||
      this.backgroundPaused ||
      (typeof document !== "undefined" && document.hidden) ||
      !this.ctx ||
      !this.masterGain
    ) {
      return false;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return true;
  }

  public playDash(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      filter.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.45, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      src.connect(filter).connect(ng).connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.18);
    }
  }

  public playSmash(chain = 1): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const pitchBoost = Math.min(1.8, 1 + (chain - 1) * 0.12);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(950 * pitchBoost, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.22);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.75, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(filter).connect(ng).connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.25);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(135 * pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCombo(combo: number): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const scale = [330, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.09);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playTelegraph(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(72, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.42);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(320, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playAttackFire(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(480, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.32);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.6, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(filter).connect(ng).connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.35);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.28);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playHurt(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.26);
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playWin(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playLose(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [261.63, 233.08, 196, 146.83];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(filter).connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }
}
