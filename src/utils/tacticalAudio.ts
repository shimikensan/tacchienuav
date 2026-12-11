import type {
  AESARadarParams,
  RFJammerParams,
  SensorFusionParams,
  SimulationTelemetry,
  SubsystemId,
} from '../types/cuas';
import { angularDiffDeg } from './physics';

/**
 * Pure Web Audio API tactical sound synthesizer for C-UAS 3D Simulator.
 * Generates procedural radar sweep pings, RF detection & Remote ID chirps,
 * Slew-to-Cue lock tones, and red-alert alarms for target lock & electronic suppression.
 */
export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private enabled = true;
  private volume = 0.5;
  private disposed = false;

  // Edge-detection & cooldown state
  private lastSubsystem: SubsystemId | null = null;
  private prevScanAzDeg: number | null = null;
  private lastRadarPingMs = 0;
  private lastRadarEchoMs = 0;

  private prevRfDetected = false;
  private prevRidDecoded = false;
  private lastRfAlertMs = 0;

  private prevLockActive = false;
  private prevSuppressionActive = false;
  private lastRedAlarmMs = 0;

  private prevFusionPhase: string | null = null;
  private lastSlewBeepMs = 0;

  /**
   * Lazily initializes & unlocks the Web Audio API AudioContext inside a user gesture.
   * Returns true if the audio graph is running and ready to synthesize sound.
   */
  public unlock(): boolean {
    if (this.disposed) return false;
    if (typeof window === 'undefined') return false;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx.state === 'running';
  }

  public isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.unlock();
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(enabled ? this.volume : 0, now, 0.025);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain && this.enabled) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.025);
    }
  }

  private getOutputNode(): AudioNode | null {
    if (!this.enabled || this.disposed) return null;
    if (!this.ctx || !this.compressor || this.ctx.state !== 'running') return null;
    return this.compressor;
  }

  /* ============================================================================
   * 1. CONFIRMATION CHIME (WHEN USER ENABLES AUDIO)
   * ============================================================================ */
  public playEnableChime(): void {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t0 = this.ctx.currentTime;

    this.scheduleTone(out, 988, 0.075, t0, 0.16, 'sine', 0.005);
    this.scheduleTone(out, 1480, 0.13, t0 + 0.08, 0.14, 'sine', 0.005);
  }

  /* ============================================================================
   * 2. RADAR SWEEP BEEP / TARGET ECHO PING
   * ============================================================================ */
  public playRadarSweepPing(isTargetEcho = false): void {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t0 = this.ctx.currentTime;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isTargetEcho ? 1760 : 1360, t0);
    filter.Q.setValueAtTime(isTargetEcho ? 4.5 : 3.2, t0);
    filter.connect(out);

    // Primary radar console ping
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isTargetEcho ? 1760 : 1360, t0);
    osc.frequency.exponentialRampToValueAtTime(isTargetEcho ? 1680 : 1290, t0 + 0.16);

    const peak = isTargetEcho ? 0.24 : 0.15;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (isTargetEcho ? 0.22 : 0.15));

    osc.connect(gain);
    gain.connect(filter);
    osc.start(t0);
    osc.stop(t0 + 0.24);

    // Subtle crisp 2nd harmonic metallic shimmer
    const harm = this.ctx.createOscillator();
    const harmGain = this.ctx.createGain();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(isTargetEcho ? 3520 : 2720, t0);
    harmGain.gain.setValueAtTime(0.0001, t0);
    harmGain.gain.linearRampToValueAtTime(peak * 0.26, t0 + 0.003);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
    harm.connect(harmGain);
    harmGain.connect(filter);
    harm.start(t0);
    harm.stop(t0 + 0.1);
  }

  /* ============================================================================
   * 3. RF DETECTION & REMOTE ID DECODED ALERT CHIRP
   * ============================================================================ */
  public playRFDetectionChirp(remoteIdDecoded: boolean): void {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t0 = this.ctx.currentTime;

    if (remoteIdDecoded) {
      // Crisp 3-pulse ascending digital Remote ID telemetry packet chirp
      const freqs = [1046, 1318, 1760];
      freqs.forEach((f, idx) => {
        const start = t0 + idx * 0.068;
        this.scheduleTone(out, f, 0.058, start, 0.16, 'triangle', 0.004);
      });
    } else {
      // Dual-tone SDR RF direction-finding alert beep
      this.scheduleTone(out, 880, 0.075, t0, 0.16, 'sine', 0.004);
      this.scheduleTone(out, 1320, 0.095, t0 + 0.085, 0.18, 'triangle', 0.004);
    }
  }

  /* ============================================================================
   * 4. SLEW-TO-CUE SERVO HANDOFF BLIP
   * ============================================================================ */
  public playSlewCueBeep(): void {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t0 = this.ctx.currentTime;

    this.scheduleTone(out, 1480, 0.045, t0, 0.14, 'sine', 0.003);
    this.scheduleTone(out, 1975, 0.065, t0 + 0.06, 0.15, 'sine', 0.003);
  }

  /* ============================================================================
   * 5. RED ALERT ALARM (TARGET LOCK / ELECTRONIC SUPPRESSION)
   * ============================================================================ */
  public playRedAlarm(variant: 'lock' | 'suppression'): void {
    const out = this.getOutputNode();
    if (!out || !this.ctx) return;
    const t0 = this.ctx.currentTime;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(variant === 'suppression' ? 2100 : 1850, t0);
    lpf.Q.setValueAtTime(2.2, t0);
    lpf.connect(out);

    if (variant === 'suppression') {
      // Urgent red-alert klaxon sweep for active jamming / GNSS spoofing / takeover
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      sub.type = 'triangle';

      osc.frequency.setValueAtTime(640, t0);
      osc.frequency.linearRampToValueAtTime(1060, t0 + 0.19);
      osc.frequency.linearRampToValueAtTime(640, t0 + 0.38);

      sub.frequency.setValueAtTime(320, t0);
      sub.frequency.linearRampToValueAtTime(530, t0 + 0.19);
      sub.frequency.linearRampToValueAtTime(320, t0 + 0.38);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
      gain.gain.setValueAtTime(0.17, t0 + 0.32);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

      osc.connect(gain);
      sub.connect(gain);
      gain.connect(lpf);

      osc.start(t0);
      sub.start(t0);
      osc.stop(t0 + 0.44);
      sub.stop(t0 + 0.44);
    } else {
      // Tactical dual-pulse target-lock red alarm (AESA lock / EO-IR ID / Fusion Confirmed)
      const pulses = [
        { offset: 0, freq: 920 },
        { offset: 0.15, freq: 690 },
      ];
      for (const p of pulses) {
        const start = t0 + p.offset;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(p.freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.15, start + 0.008);
        gain.gain.setValueAtTime(0.13, start + 0.095);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

        osc.connect(gain);
        gain.connect(lpf);
        osc.start(start);
        osc.stop(start + 0.14);
      }
    }
  }

  private scheduleTone(
    dest: AudioNode,
    freq: number,
    durationSec: number,
    startTime: number,
    peakGain: number,
    type: OscillatorType,
    attackSec: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.015);
  }

  /* ============================================================================
   * TELEMETRY-DRIVEN TACTICAL AUDIO ORCHESTRATOR
   * ============================================================================ */
  public processTelemetry(
    telemetry: SimulationTelemetry,
    aesaParams: AESARadarParams,
    fusionParams: SensorFusionParams,
    jammerParams: RFJammerParams
  ): void {
    if (!this.enabled || this.disposed) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = performance.now();
    const sub = telemetry.subsystem;

    // Reset edge trackers cleanly on subsystem tab change
    if (this.lastSubsystem !== sub) {
      this.lastSubsystem = sub;
      this.prevScanAzDeg = telemetry.aesaRadar.scanAzimuthDeg;
      this.prevRfDetected = false;
      this.prevRidDecoded = false;
      this.prevLockActive = false;
      this.prevSuppressionActive = false;
      this.prevFusionPhase = null;
    }

    // 1. RADAR SWEEP BEEP (AESA Radar & Sensor Fusion with Radar active)
    const radarActiveInView =
      sub === 'aesa-radar' || (sub === 'sensor-fusion' && fusionParams.enableRadar);
    if (radarActiveInView) {
      const scanAz = telemetry.aesaRadar.scanAzimuthDeg;
      const prevAz = this.prevScanAzDeg ?? scanAz;
      const wrapped = scanAz < prevAz - 120; // passed 0° North
      const sweepMinIntervalMs =
        aesaParams.arrayConfig === 'rotating-360'
          ? Math.max(750, Math.min(2600, (60 / Math.max(6, aesaParams.rotationRpm)) * 500))
          : 1250;

      if ((wrapped || now - this.lastRadarPingMs >= sweepMinIntervalMs) && now - this.lastRadarPingMs >= 700) {
        this.lastRadarPingMs = now;
        this.playRadarSweepPing(false);
      }

      // Crisp radar target echo return ping when sweep crosses tracked UAV bearing (single or swarm)
      if (telemetry.swarm.enabled) {
        const sweptLocked = telemetry.swarm.targets.some(
          (tgt) =>
            tgt.radarChannelState === 'LOCKED' &&
            angularDiffDeg(scanAz, tgt.azimuthDeg) <= 18
        );
        if (sweptLocked && now - this.lastRadarEchoMs >= 800) {
          this.lastRadarEchoMs = now;
          this.playRadarSweepPing(true);
        }
      } else if (telemetry.aesaRadar.status === 'TRACKING') {
        const uavAz = telemetry.aesaRadar.uavAzimuthDeg;
        if (angularDiffDeg(scanAz, uavAz) <= 18 && now - this.lastRadarEchoMs >= 950) {
          this.lastRadarEchoMs = now;
          this.playRadarSweepPing(true);
        }
      }
      this.prevScanAzDeg = scanAz;
    }

    // 2. RF DETECTION & REMOTE ID CHIRP (RF Sensor & Sensor Fusion with RF active)
    const rfActiveInView = sub === 'rf-sensor' || (sub === 'sensor-fusion' && fusionParams.enableRF);
    if (rfActiveInView) {
      const rfDetected = telemetry.swarm.enabled
        ? telemetry.swarm.rfDetectedCount > 0
        : telemetry.rfSensor.status === 'DETECTED';
      const ridDecoded = telemetry.swarm.enabled
        ? telemetry.swarm.remoteIdDecodedCount > 0
        : rfDetected && telemetry.rfSensor.remoteId.status === 'DECODED';

      const risingRf = rfDetected && !this.prevRfDetected;
      const risingRid = ridDecoded && !this.prevRidDecoded;
      const periodicRf = rfDetected && now - this.lastRfAlertMs >= 2600;

      if (risingRf || risingRid || periodicRf) {
        this.lastRfAlertMs = now;
        this.playRFDetectionChirp(ridDecoded);
      }
      this.prevRfDetected = rfDetected;
      this.prevRidDecoded = ridDecoded;
    }

    // 3. SLEW-TO-CUE HANDOFF BLIP (Sensor Fusion transitions)
    if (sub === 'sensor-fusion') {
      const phase = telemetry.sensorFusion.phase;
      if (
        phase !== this.prevFusionPhase &&
        (phase === 'SLEWING' || phase === 'OPTICAL_LOCK' || phase === 'FUSED_CONFIRMED') &&
        now - this.lastSlewBeepMs >= 450
      ) {
        this.lastSlewBeepMs = now;
        this.playSlewCueBeep();
      }
      this.prevFusionPhase = phase;
    }

    // 4. RED ALERT ALARM — TARGET LOCK OR ACTIVE ELECTRONIC SUPPRESSION
    const suppressionActive =
      sub === 'rf-jammer' &&
      jammerParams.txEnabled &&
      (telemetry.swarm.enabled
        ? telemetry.swarm.suppressedCount > 0
        : telemetry.rfJammer.failSafeState !== 'NORMAL');

    const targetLockActive =
      (sub === 'aesa-radar' &&
        (telemetry.swarm.enabled
          ? telemetry.swarm.lockedCount > 0
          : telemetry.aesaRadar.status === 'TRACKING')) ||
      (sub === 'eo-ir' && telemetry.eoIr.status === 'IDENTIFIED') ||
      (sub === 'sensor-fusion' &&
        (telemetry.sensorFusion.phase === 'FUSED_CONFIRMED' ||
          telemetry.sensorFusion.phase === 'OPTICAL_LOCK'));

    if (suppressionActive) {
      const rising = !this.prevSuppressionActive;
      if (rising || now - this.lastRedAlarmMs >= 1150) {
        this.lastRedAlarmMs = now;
        this.playRedAlarm('suppression');
      }
    } else if (targetLockActive) {
      const rising = !this.prevLockActive;
      if (rising || now - this.lastRedAlarmMs >= 1450) {
        this.lastRedAlarmMs = now;
        this.playRedAlarm('lock');
      }
    }

    this.prevSuppressionActive = suppressionActive;
    this.prevLockActive = targetLockActive;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
    }
  }
}
