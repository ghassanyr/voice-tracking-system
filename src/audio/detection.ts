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
  /** A channel this many times louder than the other is the only speaker: the quieter one is mic bleed */
  bleedRatio: number;
  /** Seconds. An unconfirmed sound that stops for longer than this is forgotten */
  maxSpeechGapSeconds: number;
  /** Seconds of speech the voice strategy learns each person's voice from */
  voiceSampleSeconds: number;
  /** Seconds of sound the voice strategy looks at for each decision. The decision comes half of this late. */
  voiceWindowSeconds: number;
  /** Voice strategy: less speech than this (seconds) around a block is a click or a cough, not someone talking */
  voiceMinSpeechSeconds: number;
  /**
   * Voice strategy: the pitch only counts when the two samples differ by more than this many normal
   * variations. For voices of a similar height it made the result worse: people change their pitch more
   * than they differ.
   */
  voicePitchDifference: number;
  /** How sure pitchy must be (0 to 1) that a block has a pitch. Below it the block has no clear pitch. */
  voicePitchClarity: number;
  /** The range of a speaking voice in Hz. A pitch outside it is a measuring mistake or not a voice. */
  voicePitchMinHz: number;
  voicePitchMaxHz: number;
  /** Seconds of speech a voice sample needs at least. With less, the spread is a guess. */
  voiceMinSampleSeconds: number;
  /** Seconds of speech with a clear pitch a voice sample needs, to learn the pitch */
  voiceMinPitchSeconds: number;
  /** Semitones. A very even sample must not make every small change of pitch count as another person. */
  voiceMinPitchSpread: number;
}

/**
 * Detection state types
 */
export type DetectedState = 'host' | 'guest' | 'silence';
export type ChannelLevels = [number, number]; // [hostLevel, guestLevel], 0 to 1

/** What a short block of one mixed channel sounds like. Used to tell two voices apart. */
export interface VoiceValues {
  /** How high the voice is, in Hz. null when the block has no clear pitch. */
  pitchHz: number | null;
  /** Spectral values (MFCCs) that describe the character of the voice. null for a silent block. */
  mfcc: number[] | null;
}

/** One short block of sound, measured before detection */
export interface Measurement {
  /** One mixed channel gives the same level twice */
  levels: ChannelLevels;
  /** Only for one mixed channel. Missing for separate channels and the test buttons. */
  voice?: VoiceValues;
  /** How long the block is, in seconds. Only set together with `voice`. */
  seconds?: number;
}

/** Who is audible at this instant, before any tolerance is applied */
export type AudibleSpeaker = 'host' | 'guest' | 'both' | 'none';

/**
 * Tolerance configuration
 */
export interface Tolerances {
  start: number; // seconds - a new speaker must keep talking this long to be confirmed
  end: number;   // seconds - the quiet must last this long before the state becomes silence
  maxGap: number; // seconds - a not yet confirmed speaker may pause this long without starting over
}

/**
 * Detection result
 */
export interface DetectionResult {
  state: DetectedState;
  levels: ChannelLevels;
  /** Who is audible right now, before any tolerance. For showing on screen. */
  audible: AudibleSpeaker;
  /**
   * When the current state really started, in seconds on the same clock as `now`.
   * For a speaker: their first sound (the start wait is backdated).
   * For silence: the moment the quiet began.
   */
  stateStartTime: number;
  /** The moment this answer is about, in seconds. A strategy that waits for later sound answers late. */
  time: number;
  /** True while both people are audible and the current state is kept (overlap) */
  statePreserved: boolean;
}

/** The part of a result that the shared tolerance filter decides */
export type FilterResult = Omit<DetectionResult, 'levels' | 'audible' | 'time'>;

/**
 * Strategy interface for speaker detection
 * Allows interchangeable detection strategies (channel-based, voice-based, etc.)
 */
export interface SpeakerDetectionStrategy {
  /**
   * Seconds of sound one decision looks at. The answers come half of this late, so the screen shows
   * the stopwatch that much later and it never has to go back. 0 for a strategy that answers at once.
   */
  readonly windowSeconds: number;

  /**
   * Process a new measurement and return the detected state.
   * @param measurement The levels and, for one mixed channel, the voice values
   * @param tolerances Start and end tolerance in seconds
   * @param now Current time in seconds, from a steadily increasing clock (performance.now() / 1000)
   * @returns DetectionResult with the current state and metadata
   */
  detect(measurement: Measurement, tolerances: Tolerances, now: number): DetectionResult;

  /** Forget everything and go back to silence, for example when the input stops. */
  reset(): void;
}

/**
 * Applies the start and stop waits to the "who is audible" signal. Shared by all strategies.
 * - Start wait: a new speaker is only a candidate until they have kept talking for `start` seconds.
 *   Pauses up to `maxGap` do not break the run, longer ones start it over, so separate short
 *   sounds never add up. Once confirmed, the state is backdated to their first sound.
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
  private candidateHeardAt = 0;
  /** When everyone went quiet. null while someone is audible. */
  private quietSince: number | null = null;

  update(audible: AudibleSpeaker, tolerances: Tolerances, now: number): FilterResult {
    if (this.stateSince === null) this.stateSince = now;

    if (this.candidate !== null) {
      if (now - this.candidateHeardAt > tolerances.maxGap) this.candidate = null;
      else if (audible === this.candidate || audible === 'both') this.candidateHeardAt = now;
    }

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
      this.candidateHeardAt = now;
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

  private result(statePreserved: boolean): FilterResult {
    return { state: this.state, stateStartTime: this.stateSince ?? 0, statePreserved };
  }
}

/** The settings the channel strategy is built from. The waits are passed to detect() instead. */
export type ChannelSettings = Pick<DetectionSettings, 'ambientNoiseFloor' | 'bleedRatio'>;

/**
 * Who is audible when each person has their own level.
 * A level above the room noise floor means that person is audible. Each mic also picks up the other
 * person, so when both are above the floor the levels are compared.
 */
export function audibleFromLevels([hostLevel, guestLevel]: ChannelLevels, settings: ChannelSettings): AudibleSpeaker {
  let hostActive = hostLevel > settings.ambientNoiseFloor;
  let guestActive = guestLevel > settings.ambientNoiseFloor;

  if (hostActive && guestActive) {
    if (hostLevel >= guestLevel * settings.bleedRatio) guestActive = false;
    else if (guestLevel >= hostLevel * settings.bleedRatio) hostActive = false;
  }
  return hostActive && guestActive ? 'both' : hostActive ? 'host' : guestActive ? 'guest' : 'none';
}

/**
 * Channel-based detection strategy, for a separate channel per person (see audibleFromLevels).
 * The start and stop waits come from the shared ToleranceFilter.
 */
export class ChannelBasedDetection implements SpeakerDetectionStrategy {
  readonly windowSeconds = 0;
  private settings: ChannelSettings;
  private filter = new ToleranceFilter();

  constructor(settings: ChannelSettings) {
    this.settings = settings;
  }

  detect({ levels }: Measurement, tolerances: Tolerances, now: number): DetectionResult {
    const audible = audibleFromLevels(levels, this.settings);
    return { ...this.filter.update(audible, tolerances, now), levels, audible, time: now };
  }

  reset(): void {
    this.filter.reset();
  }
}
