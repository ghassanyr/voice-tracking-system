/**
 * Test Audio Engine for deterministic channel-based testing
 * 
 * Generates controlled test signals without requiring a physical microphone.
 * Supports:
 * - Silence (no audio)
 * - Host-only signal on channel 0
 * - Guest-only signal on channel 1
 * - Overlapping speech (both channels active)
 * - Short noises/acknowledgments
 * - Configurable amplitude and duration
 */

export interface TestSignal {
  /** Channel 0 (host) amplitude 0 to 1 */
  hostLevel: number;
  /** Channel 1 (guest) amplitude 0 to 1 */
  guestLevel: number;
  /** Duration in seconds */
  duration: number;
  /** Start time in seconds from test start */
  startTime: number;
}

/**
 * Generates a test signal at a specific time.
 * Returns the channel levels [hostLevel, guestLevel] at the given time.
 */
export function getTestSignalLevels(timeSeconds: number, signals: TestSignal[]): [number, number] {
  let hostLevel = 0;
  let guestLevel = 0;

  for (const signal of signals) {
    if (timeSeconds >= signal.startTime && timeSeconds < signal.startTime + signal.duration) {
      hostLevel = signal.hostLevel;
      guestLevel = signal.guestLevel;
    }
  }

  return [hostLevel, guestLevel];
}

