// Procedural Web Audio synthesizer + Zone-Based BGM Scheduler for Budai Coast

import { RadioStationId } from '../types/game';

export type BgmZone = 'harbor' | 'scenic' | 'temple' | 'campus' | 'highway' | 'town' | 'pursuit';

interface BgmThemeSpec {
  label: string;
  tempoMs: number;
  chords: number[][];
  arp: number[];
  wave: OscillatorType;
  bassWave: OscillatorType;
}

const BGM_THEMES: Record<BgmZone, BgmThemeSpec> = {
  harbor: {
    label: '布袋漁港海風 Chill-Hop',
    tempoMs: 420,
    chords: [
      [130.81, 164.81, 196.0],
      [110.0, 130.81, 164.81],
      [174.61, 220.0, 261.63],
      [146.83, 174.61, 220.0],
    ],
    arp: [261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 261.63],
    wave: 'triangle',
    bassWave: 'sine',
  },
  scenic: {
    label: '高跟鞋 & 好美濕地夕陽海韻',
    tempoMs: 480,
    chords: [
      [146.83, 174.61, 220.0],
      [196.0, 246.94, 293.66],
      [130.81, 164.81, 196.0],
      [164.81, 196.0, 246.94],
    ],
    arp: [392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 329.63],
    wave: 'sine',
    bassWave: 'triangle',
  },
  temple: {
    label: '嘉應廟 · 建德宮 民俗絲竹韻',
    tempoMs: 460,
    chords: [
      [146.83, 220.0, 293.66],
      [130.81, 196.0, 261.63],
      [164.81, 246.94, 329.63],
      [146.83, 220.0, 261.63],
    ],
    // Traditional Taiwanese Pentatonic D-E-G-A-B-D
    arp: [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 440.0, 392.0],
    wave: 'sine',
    bassWave: 'sine',
  },
  campus: {
    label: '布袋校園 · 青春鐘聲輕奏',
    tempoMs: 390,
    chords: [
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
      [164.81, 196.0, 246.94],
      [130.81, 164.81, 220.0],
    ],
    arp: [523.25, 440.0, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0],
    wave: 'sine',
    bassWave: 'triangle',
  },
  highway: {
    label: '台61西濱狂飆 Synthwave',
    tempoMs: 240,
    chords: [
      [110.0, 164.81, 220.0],
      [98.0, 146.83, 196.0],
      [87.31, 130.81, 174.61],
      [98.0, 146.83, 196.0],
    ],
    arp: [220.0, 261.63, 329.63, 440.0, 329.63, 261.63, 220.0, 329.63],
    wave: 'sawtooth',
    bassWave: 'sawtooth',
  },
  town: {
    label: '布袋小鎮夜市 Groove',
    tempoMs: 340,
    chords: [
      [130.81, 196.0, 246.94],
      [146.83, 220.0, 261.63],
      [110.0, 164.81, 220.0],
      [196.0, 246.94, 293.66],
    ],
    arp: [329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 261.63, 392.0],
    wave: 'triangle',
    bassWave: 'triangle',
  },
  pursuit: {
    label: '警匪追逐！布袋夜間警戒',
    tempoMs: 195,
    chords: [
      [110.0, 155.56, 220.0],
      [116.54, 164.81, 233.08],
      [98.0, 146.83, 196.0],
      [103.83, 155.56, 207.65],
    ],
    arp: [440.0, 466.16, 440.0, 392.0, 440.0, 523.25, 466.16, 440.0],
    wave: 'sawtooth',
    bassWave: 'sawtooth',
  },
};

export const RADIO_STATION_LABELS: Record<RadioStationId, string> = {
  auto: '自動區域音軌',
  chill: 'FM 98.7 夕陽海岸 Chill',
  synthwave: 'FM 102.5 西濱 Vice Synthwave',
  folk: 'AM 88.3 嘉南廟口五聲調',
  hiphop: 'FM 106.9 鹽海夜景 Hip-Hop',
  off: '電台關閉',
};

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private driftSource: AudioBufferSourceNode | null = null;
  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenLfo: OscillatorNode | null = null;

  // Zone BGM & GTA Radio Bus
  private bgmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmZone: BgmZone = 'harbor';
  private bgmEnabled = true;
  private radioStation: RadioStationId = 'auto';
  private bgmStep = 0;
  private bgmNextNoteTime = 0;

  private muted = false;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled && this.radioStation !== 'off';
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled) {
      this.radioStation = 'off';
    } else if (this.radioStation === 'off') {
      this.radioStation = 'auto';
    }
    if (this.bgmBus && this.ctx) {
      this.bgmBus.gain.setTargetAtTime(this.isBgmEnabled() ? 0.34 : 0, this.ctx.currentTime, 0.12);
    }
  }

  public toggleBgm(): boolean {
    this.setBgmEnabled(!this.isBgmEnabled());
    return this.isBgmEnabled();
  }

  public getRadioStation(): RadioStationId {
    return this.radioStation;
  }

  public setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.bgmEnabled = station !== 'off';
    if (this.bgmBus && this.ctx) {
      this.bgmBus.gain.setTargetAtTime(this.isBgmEnabled() ? 0.34 : 0, this.ctx.currentTime, 0.1);
    }
  }

  public cycleRadioStation(): RadioStationId {
    const order: RadioStationId[] = ['auto', 'chill', 'synthwave', 'folk', 'hiphop', 'off'];
    const next = order[(order.indexOf(this.radioStation) + 1) % order.length];
    this.setRadioStation(next);
    return next;
  }

  public getRadioLabel(): string {
    return RADIO_STATION_LABELS[this.radioStation];
  }

  public getBgmLabel(): string {
    if (this.radioStation === 'off' || !this.bgmEnabled) return '電台已關閉';
    if (this.radioStation !== 'auto') return RADIO_STATION_LABELS[this.radioStation];
    return BGM_THEMES[this.bgmZone].label;
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // BGM Soft Low-Pass Bus
      const bgmFilter = ctx.createBiquadFilter();
      bgmFilter.type = 'lowpass';
      bgmFilter.frequency.value = 1800;
      bgmFilter.Q.value = 0.8;

      const bgmBus = ctx.createGain();
      bgmBus.gain.value = this.bgmEnabled ? 0.34 : 0;
      bgmFilter.connect(bgmBus);
      bgmBus.connect(master);
      this.bgmFilter = bgmFilter;
      this.bgmBus = bgmBus;
      this.bgmNextNoteTime = ctx.currentTime + 0.1;

      // Continuous vehicle engine synth
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      filter.Q.value = 2.4;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 52;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 104;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc = osc1;
      this.engineSubOsc = osc2;
      this.engineFilter = filter;
      this.engineGain = engGain;

      // Tire screech noise loop
      const bufferSize = ctx.sampleRate * 1.5;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuffer;
      driftSrc.loop = true;

      const driftBand = ctx.createBiquadFilter();
      driftBand.type = 'bandpass';
      driftBand.frequency.value = 1450;
      driftBand.Q.value = 5.5;

      const dGain = ctx.createGain();
      dGain.gain.value = 0;

      driftSrc.connect(driftBand);
      driftBand.connect(dGain);
      dGain.connect(master);
      driftSrc.start();

      this.driftSource = driftSrc;
      this.driftFilter = driftBand;
      this.driftGain = dGain;

      // Police siren LFO synth
      const sOsc = ctx.createOscillator();
      sOsc.type = 'triangle';
      sOsc.frequency.value = 740;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 1.6;

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 220;

      const sGain = ctx.createGain();
      sGain.gain.value = 0;

      lfo.connect(lfoDepth);
      lfoDepth.connect(sOsc.frequency);
      sOsc.connect(sGain);
      sGain.connect(master);

      sOsc.start();
      lfo.start();

      this.sirenOsc = sOsc;
      this.sirenLfo = lfo;
      this.sirenGain = sGain;

      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  public updateBgm(zone: BgmZone, wantedLevel: number, isPlaying: boolean): void {
    let resolvedZone: BgmZone = wantedLevel >= 1 && isPlaying ? 'pursuit' : zone;
    if (this.radioStation === 'chill') resolvedZone = 'scenic';
    else if (this.radioStation === 'synthwave') resolvedZone = 'highway';
    else if (this.radioStation === 'folk') resolvedZone = 'temple';
    else if (this.radioStation === 'hiphop') resolvedZone = 'town';

    if (resolvedZone !== this.bgmZone) {
      this.bgmZone = resolvedZone;
    }

    if (
      !this.initialized ||
      !this.ctx ||
      !this.bgmFilter ||
      !this.bgmBus ||
      this.muted ||
      !this.isBgmEnabled() ||
      !isPlaying
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (this.bgmNextNoteTime < now - 0.5) {
      this.bgmNextNoteTime = now + 0.05;
    }

    const theme = BGM_THEMES[this.bgmZone];
    const stepSec = theme.tempoMs / 1000;
    this.bgmFilter.frequency.setTargetAtTime(
      this.bgmZone === 'highway' || this.bgmZone === 'pursuit' ? 2400 : 1450,
      now,
      0.2
    );

    while (this.bgmNextNoteTime < now + 0.16) {
      this.scheduleBgmStep(this.bgmNextNoteTime, theme, stepSec);
      this.bgmNextNoteTime += stepSec;
      this.bgmStep = (this.bgmStep + 1) % 32;
    }
  }

  private scheduleBgmStep(atTime: number, theme: BgmThemeSpec, stepSec: number): void {
    if (!this.ctx || !this.bgmFilter) return;

    const barIdx = Math.floor(this.bgmStep / 8) % theme.chords.length;
    const chord = theme.chords[barIdx];
    const beatInBar = this.bgmStep % 8;

    // Bass / Chord pulse on beat 0 & 4
    if (beatInBar === 0 || (this.bgmZone === 'highway' && beatInBar % 2 === 0)) {
      const bassOsc = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bassOsc.type = theme.bassWave;
      bassOsc.frequency.setValueAtTime(chord[0] * 0.5, atTime);
      const dur = this.bgmZone === 'highway' ? stepSec * 1.4 : stepSec * 3.4;
      bassGain.gain.setValueAtTime(0.001, atTime);
      bassGain.gain.linearRampToValueAtTime(0.11, atTime + 0.025);
      bassGain.gain.exponentialRampToValueAtTime(0.001, atTime + dur);
      bassOsc.connect(bassGain);
      bassGain.connect(this.bgmFilter);
      bassOsc.start(atTime);
      bassOsc.stop(atTime + dur + 0.02);
    }

    // Warm pad chord on beat 0 of each bar
    if (beatInBar === 0) {
      chord.forEach((freq) => {
        if (!this.ctx || !this.bgmFilter) return;
        const padOsc = this.ctx.createOscillator();
        const padGain = this.ctx.createGain();
        padOsc.type = 'sine';
        padOsc.frequency.setValueAtTime(freq, atTime);
        const padDur = stepSec * 7.5;
        padGain.gain.setValueAtTime(0.001, atTime);
        padGain.gain.linearRampToValueAtTime(0.038, atTime + 0.14);
        padGain.gain.exponentialRampToValueAtTime(0.001, atTime + padDur);
        padOsc.connect(padGain);
        padGain.connect(this.bgmFilter);
        padOsc.start(atTime);
        padOsc.stop(atTime + padDur + 0.03);
      });
    }

    // Melodic arpeggio note
    if (beatInBar % 2 === 0 || this.bgmZone === 'highway' || this.bgmZone === 'pursuit') {
      const arpFreq = theme.arp[this.bgmStep % theme.arp.length];
      const leadOsc = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      leadOsc.type = theme.wave;
      leadOsc.frequency.setValueAtTime(arpFreq, atTime);
      const leadDur = stepSec * 1.25;
      leadGain.gain.setValueAtTime(0.001, atTime);
      leadGain.gain.linearRampToValueAtTime(0.055, atTime + 0.02);
      leadGain.gain.exponentialRampToValueAtTime(0.001, atTime + leadDur);
      leadOsc.connect(leadGain);
      leadGain.connect(this.bgmFilter);
      leadOsc.start(atTime);
      leadOsc.stop(atTime + leadDur + 0.02);
    }
  }

  public updateContinuous(
    inVehicle: boolean,
    speedRatio: number,
    isScooter: boolean,
    driftAmount: number,
    wantedLevel: number,
    isPlaying: boolean
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isPlaying) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.driftGain?.gain.setTargetAtTime(0, now, 0.08);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    if (inVehicle && this.engineOsc && this.engineSubOsc && this.engineFilter && this.engineGain) {
      const clamped = Math.max(0, Math.min(1.3, speedRatio));
      // Simulated 4-speed gear teeth modulation
      const gearPitch = ((clamped * 3.4) % 1) * 0.45 + clamped * 0.55;
      const baseHz = isScooter ? 72 + gearPitch * 130 : 44 + gearPitch * 96;
      this.engineOsc.frequency.setTargetAtTime(baseHz, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(baseHz * 1.98, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(180 + clamped * 580, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.08 + clamped * 0.09, now, 0.06);
    } else {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.06);
    }

    if (this.driftGain && this.driftFilter) {
      const screech = inVehicle ? Math.max(0, Math.min(1, driftAmount)) : 0;
      this.driftGain.gain.setTargetAtTime(screech * 0.14, now, 0.04);
      this.driftFilter.frequency.setTargetAtTime(1250 + screech * 450, now, 0.05);
    }

    if (this.sirenGain) {
      const sirenVol = wantedLevel > 0 ? Math.min(0.09, 0.03 + wantedLevel * 0.014) : 0;
      this.sirenGain.gain.setTargetAtTime(sirenVol, now, 0.12);
    }
  }

  public playImpact(strength = 0.6): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);

    gain.gain.setValueAtTime(Math.min(0.45, 0.14 + strength * 0.28), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playPickup(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.18, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.24);
    });
  }

  public playMissionComplete(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.2, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.48);
    });
  }

  public playHorn(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [340, 425].forEach((freq) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.setValueAtTime(0.09, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }

  public playIntroStinger(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [130.81, 196.0, 261.63, 329.63, 392.0];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(idx < 2 ? 0.08 : 0.06, now + 0.35 + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.9);
    });
  }

  public playRadioChirp(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.setValueAtTime(1780, now + 0.05);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLockClick(success: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = success ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(success ? 1380 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(success ? 1860 : 140, now + 0.07);
    gain.gain.setValueAtTime(success ? 0.16 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playLockUnlock(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [987.77, 1318.51].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.18, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.2);
    });
  }

  public playGlassShatter(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.34);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.8);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    // Metallic crunch impact underneath glass
    this.playImpact(0.75);
  }

  public playCarAlarm(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.24;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, t0);
      osc.frequency.setValueAtTime(1180, t0 + 0.09);
      gain.gain.setValueAtTime(0.07, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    }
  }

  public playWastedStinger(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [196.0, 146.83, 110.0, 73.42];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + idx * 0.18 + 0.55);
      gain.gain.setValueAtTime(0.18, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.68);
    });
  }

  public playSkyZoomWhoosh(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.75);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.8);
  }

  public playCameraShutter(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2100, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playGunshot(distance = 0): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.18, 1 - distance / 75);

    // Sharp supersonic crack burst
    const len = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.38 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    // Low punchy barrel kick
    const kick = this.ctx.createOscillator();
    const kickGain = this.ctx.createGain();
    kick.type = 'triangle';
    kick.frequency.setValueAtTime(210, now);
    kick.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    kickGain.gain.setValueAtTime(0.26 * atten, now);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    kick.connect(kickGain);
    kickGain.connect(this.masterGain);
    kick.start(now);
    kick.stop(now + 0.11);
  }

  public playBodyHit(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.driftSource?.stop();
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
