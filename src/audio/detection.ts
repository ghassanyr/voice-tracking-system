/**
 * Speaker Detection
 * Determines whether the host, the guest, or nobody (silence) is speaking.
 *
 * Each strategy only decides who is audible at this instant (host, guest, both or none).
 * The shared ToleranceFilter then applies the start and stop waits, so every strategy
 * behaves the same way (see README, Tolerances).
 */

/**
 * Settings interface (loaded from settings.json)
 */
export interface DetectionSettings {
  strategy: 'channel' | 'voice';
  micSensitivity: number;
  startToleranceSeconds: number;
  endToleranceSeconds: number;
  ambientNoiseFloor: number;
}

/**
 * Detection state types
 */
export type DetectedState = 'host' | 'guest' | 'silence';
export type ChannelLevels = [number, number]; // [hostLevel, guestLevel], 0 to 1

/** Who is audible at this instant, before any tolerance is applied */
export type AudibleSpeaker = 'host' | 'guest' | 'both' | 'none';

/**
 * Tolerance configuration
 */
export interface Tolerances {
  start: number; // seconds - a new speaker must keep talking this long to be confirmed
  end: number;   // seconds - the quiet must last this long before the state becomes silence
}

/**
 * Detection result
 */
export interface DetectionResult {
  state: DetectedState;
  levels: ChannelLevels;
  /**
   * When the current state really started, in seconds on the same clock as `now`.
   * For a speaker: their first sound (the start wait is backdated).
   * For silence: the moment the quiet began.
   */
  stateStartTime: number;
  /** True while both people are audible and the current state is kept (overlap) */
  statePreserved: boolean;
}

/**
 * Strategy interface for speaker detection
 * Allows interchangeable detection strategies (channel-based, voice-based, etc.)
 */
export interface SpeakerDetectionStrategy {
  /**
   * Process new measurements and return the detected state.
   * @param levels [hostChannelLevel, guestChannelLevel] in 0-1 range
   * @param tolerances Start and end tolerance in seconds
   * @param now Current time in seconds, from a steadily increasing clock (performance.now() / 1000)
   * @returns DetectionResult with the current state and metadata
   */
  detect(levels: ChannelLevels, tolerances: Tolerances, now: number): DetectionResult;

  /** Forget everything and go back to silence, for example when the input stops. */
  reset(): void;
}

/**
 * Applies the start and stop waits to the "who is audible" signal. Shared by all strategies.
 * - Start wait: a new speaker is only a candidate until they have kept talking for `start` seconds.
 *   Pauses shorter than the stop wait do not break the run. Once confirmed, the state is
 *   backdated to their first sound.
 * - Stop wait: the quiet must last `end` seconds without any sound before the state becomes silence.
 * - Overlap: while both are audible, the current state is kept.
 * - A short sound from the other person ("hı hı", a cough) is dropped as soon as the
 *   current speaker continues.
 */
export class ToleranceFilter {
  private state: DetectedState = 'silence';
  /** When the confirmed state really began. null until the first update. */
  private stateSince: number | null = null;
  /** A speaker who is audible but not confirmed yet */
  private candidate: 'host' | 'guest' | null = null;
  private candidateSince = 0;
  /** When everyone went quiet. null while someone is audible. */
  private quietSince: number | null = null;

  update(audible: AudibleSpeaker, tolerances: Tolerances, now: number): Omit<DetectionResult, 'levels'> {
    if (this.stateSince === null) this.stateSince = now;

    if (audible === 'none') {
      if (this.quietSince === null) this.quietSince = now;
      if (now - this.quietSince >= tolerances.end) {
        // Quiet long enough: drop a half-started candidate and end the current speaker
        this.candidate = null;
        if (this.state !== 'silence') this.confirm('silence', this.quietSince);
      }
      return this.result(false);
    }

    // Someone is audible, so the quiet run is broken
    this.quietSince = null;

    // Overlap: keep the current state
    if (audible === 'both') return this.result(true);

    // The current speaker continues: drop any short sound from the other person
    if (audible === this.state) {
      this.candidate = null;
      return this.result(false);
    }

    // A new speaker: confirm once they have kept talking for the start wait
    if (this.candidate !== audible) {
      this.candidate = audible;
      this.candidateSince = now;
    }
    if (now - this.candidateSince >= tolerances.start) {
      this.confirm(audible, this.candidateSince);
    }
    return this.result(false);
  }

  reset(): void {
    this.state = 'silence';
    this.stateSince = null;
    this.candidate = null;
    this.quietSince = null;
  }

  private confirm(state: DetectedState, since: number): void {
    this.state = state;
    this.stateSince = since;
    this.candidate = null;
  }

  private result(statePreserved: boolean): Omit<DetectionResult, 'levels'> {
    return { state: this.state, stateStartTime: this.stateSince ?? 0, statePreserved };
  }
}

/**
 * Channel-based detection strategy.
 * Each person has their own channel: a channel above the room noise floor means that person is audible.
 * The start and stop waits come from the shared ToleranceFilter.
 */
export class ChannelBasedDetection implements SpeakerDetectionStrategy {
  private settings: DetectionSettings;
  private filter = new ToleranceFilter();

  constructor(settings: DetectionSettings) {
    this.settings = settings;
  }

  detect(levels: ChannelLevels, tolerances: Tolerances, now: number): DetectionResult {
    const [hostLevel, guestLevel] = levels;
    const hostActive = hostLevel > this.settings.ambientNoiseFloor;
    const guestActive = guestLevel > this.settings.ambientNoiseFloor;

    const audible: AudibleSpeaker =
      hostActive && guestActive ? 'both' : hostActive ? 'host' : guestActive ? 'guest' : 'none';

    return { ...this.filter.update(audible, tolerances, now), levels };
  }

  reset(): void {
    this.filter.reset();
  }
}

/**
 * Factory function to create a detection strategy from settings.
 */
export function createDetectionStrategy(
  settings: DetectionSettings
): SpeakerDetectionStrategy {
  return new ChannelBasedDetection(settings);
}
