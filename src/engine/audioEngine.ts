import type { SoundtrackId } from '../types';

/**
 * Lightweight Web Audio synthesizer for tasteful product-launch music beds.
 * Supports both live preview playback and piping into MediaStreamAudioDestinationNode
 * for exported WebM video files.
 */
export class TeaserAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private isPlaying = false;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private ensureContext(forRecording = false): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.22;
      this.masterGain.connect(this.ctx.destination);
    }
    if (forRecording && !this.streamDest && this.masterGain) {
      this.streamDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.streamDest);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public start(soundtrack: SoundtrackId, options?: { forRecording?: boolean; mutedMonitor?: boolean }): MediaStream | null {
    this.stop();
    if (soundtrack === 'muted') return null;

    const forRecording = Boolean(options?.forRecording);
    const ctx = this.ensureContext(forRecording);
    if (!this.masterGain) return null;

    // During export we can optionally keep speakers quiet while still recording
    if (forRecording && options?.mutedMonitor) {
      try {
        this.masterGain.disconnect(ctx.destination);
      } catch {
        // already disconnected
      }
      if (!this.streamDest) {
        this.streamDest = ctx.createMediaStreamDestination();
      }
      this.masterGain.connect(this.streamDest);
    } else {
      try {
        this.masterGain.connect(ctx.destination);
      } catch {
        // already connected
      }
    }

    this.isPlaying = true;
    this.step = 0;

    const intervalMs = soundtrack === 'pulse' ? 250 : soundtrack === 'ambient' ? 620 : 340;
    this.triggerStep(soundtrack);
    this.timer = window.setInterval(() => {
      if (!this.isPlaying) return;
      this.step += 1;
      this.triggerStep(soundtrack);
    }, intervalMs);

    return forRecording && this.streamDest ? this.streamDest.stream : null;
  }

  private triggerStep(soundtrack: SoundtrackId) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (soundtrack === 'pulse') {
      // Modern tech launch arpeggio + soft kick pulse (C minor 9 / Eb major 7)
      const chords = [
        [130.81, 196.0, 233.08, 293.66],
        [103.83, 155.56, 196.0, 233.08],
        [155.56, 233.08, 293.66, 349.23],
        [116.54, 174.61, 220.0, 293.66],
      ];
      const bar = Math.floor(this.step / 8) % chords.length;
      const chord = chords[bar];
      const note = chord[this.step % chord.length] * (this.step % 8 >= 4 ? 2 : 1);

      // Soft plucked sine/triangle
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);

      // Kick every 2 steps
      if (this.step % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(118, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.12);
        kGain.gain.setValueAtTime(0.28, now);
        kGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        kick.connect(kGain);
        kGain.connect(this.masterGain);
        kick.start(now);
        kick.stop(now + 0.2);
      }

      // Warm pad on downbeat
      if (this.step % 8 === 0) {
        chord.slice(0, 3).forEach((freq) => {
          if (!this.ctx || !this.masterGain) return;
          const pad = this.ctx.createOscillator();
          const pGain = this.ctx.createGain();
          pad.type = 'sine';
          pad.frequency.setValueAtTime(freq, now);
          pGain.gain.setValueAtTime(0.0001, now);
          pGain.gain.linearRampToValueAtTime(0.055, now + 0.45);
          pGain.gain.linearRampToValueAtTime(0.0001, now + 2.0);
          pad.connect(pGain);
          pGain.connect(this.masterGain);
          pad.start(now);
          pad.stop(now + 2.05);
        });
      }
    } else if (soundtrack === 'ambient') {
      // Warm cinematic chord wash
      const chords = [
        [146.83, 220.0, 261.63, 329.63],
        [130.81, 196.0, 246.94, 329.63],
        [110.0, 164.81, 220.0, 261.63],
        [116.54, 174.61, 220.0, 293.66],
      ];
      if (this.step % 4 === 0) {
        const chord = chords[Math.floor(this.step / 4) % chords.length];
        chord.forEach((freq, i) => {
          if (!this.ctx || !this.masterGain) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = i === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.045, now + 0.7);
          gain.gain.linearRampToValueAtTime(0.0001, now + 2.45);
          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start(now);
          osc.stop(now + 2.5);
        });
      }
    } else if (soundtrack === 'minimal') {
      // Crisp editorial marimba-like clicks
      const notes = [329.63, 392.0, 493.88, 587.33, 493.88, 392.0];
      const freq = notes[this.step % notes.length];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }

  public stop() {
    this.isPlaying = false;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  public dispose() {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.masterGain = null;
    this.streamDest = null;
  }
}
