/**
 * Channel Based Speaker Detection Strategy
 * Determines whether the host, guest, or silence is active from separate audio channels.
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
  yellowThresholdSeconds: number;
}

/**
 * Detection state types
 */
export type DetectedState = 'host' | 'guest' | 'silence';
export type ChannelLevels = [number, number]; // [hostLevel, guestLevel], 0 to 1

/**
 * Tolerance configuration
 */
export interface Tolerances {
  start: number; // seconds - candidate must be active this long to be confirmed
  end: number;   // seconds - silence after this long switches to silence state
}

/**
 * Detection result
 */
export interface DetectionResult {
  state: DetectedState;
  levels: ChannelLevels;
  /** The actual time (in seconds) when the current state started */
  stateStartTime: number;
  /** True if the state was preserved (overlap detected, no rapid switching) */
  statePreserved: boolean;
}

/**
 * Strategy interface for speaker detection
 * Allows interchangeable detection strategies (channel-based, voice-based, etc.)
 */
export interface SpeakerDetectionStrategy {
  /**
   * Process new channel level measurements and return the detected state.
   * @param levels [hostChannelLevel, guestChannelLevel] in 0-1 range
   * @param tolerances Start and end tolerance in seconds
   * @param elapsedTime Time elapsed (in seconds) since the start of the current candidate
   * @returns DetectionResult with the current state and metadata
   */
  detect(levels: ChannelLevels, tolerances: Tolerances, elapsedTime: number): DetectionResult;
}

/**
 * Channel-based detection strategy implementation.
 * Compares host and guest channel levels to determine who is speaking.
 * Features start/end tolerance and overlap state preservation.
 */
export class ChannelBasedDetection implements SpeakerDetectionStrategy {
  private lastState: DetectedState = 'silence';
  private lastStateStartTime: number = 0;
  private stateStartActualTime: number = 0;
  private levelsAtStateChange: ChannelLevels = [0, 0];
  private silenceStartTime: number = 0;
  private settings: DetectionSettings;

  constructor(settings: DetectionSettings) {
    this.settings = settings;
  }

  detect(levels: ChannelLevels, tolerances: Tolerances, elapsedTime: number): DetectionResult {
    const [hostLevel, guestLevel] = levels;
    const result: DetectionResult = {
      state: this.lastState,
      levels,
      stateStartTime: this.lastStateStartTime,
      statePreserved: false,
    };

    const hostActive = hostLevel > this.settings.ambientNoiseFloor;
    const guestActive = guestLevel > this.settings.ambientNoiseFloor;

    // CASE 1: Both channels active -> preserve current state (prevent rapid switching)
    if (hostActive && guestActive) {
      result.statePreserved = true;
      result.state = this.lastState;
      result.stateStartTime = this.lastStateStartTime;
      return result;
    }

    // CASE 2: Only host channel active
    if (hostActive && !guestActive) {
      if (this.lastState !== 'host') {
        this.lastState = 'host';
        this.lastStateStartTime = elapsedTime;
        this.stateStartActualTime = elapsedTime;
      }
      result.state = 'host';
      result.stateStartTime = this.stateStartActualTime;
      return result;
    }

    // CASE 3: Only guest channel active
    if (guestActive && !hostActive) {
      if (this.lastState !== 'guest') {
        this.lastState = 'guest';
        this.lastStateStartTime = elapsedTime;
        this.stateStartActualTime = elapsedTime;
      }
      result.state = 'guest';
      result.stateStartTime = this.stateStartActualTime;
      return result;
    }

    // CASE 4: Both channels quiet -> check end tolerance
    if (!hostActive && !guestActive) {
      const timeInCurrentState = elapsedTime - this.lastStateStartTime;

      if (this.lastState === 'silence') {
        // Already in silence state
        result.state = 'silence';
        result.stateStartTime = elapsedTime;
        return result;
      }

      if (timeInCurrentState < tolerances.end) {
        // Brief pause - not enough time elapsed, keep current state
        result.state = this.lastState;
        result.stateStartTime = this.lastStateStartTime;
        return result;
      }

      // Enough silence time elapsed - switch to silence
      this.lastState = 'silence';
      this.lastStateStartTime = elapsedTime;
      this.stateStartActualTime = elapsedTime;
      result.state = 'silence';
      result.stateStartTime = elapsedTime;
      return result;
    }

    // Fallback: preserve current state
    result.state = this.lastState;
    return result;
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