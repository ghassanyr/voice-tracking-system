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

/**
 * Test scenario definitions
 * Each scenario provides a set of signals and expected detection behavior
 */

export const TEST_SCENARIOS = {
  /** Complete silence - no speech on either channel */
  SILENCE: {
    signals: [] as TestSignal[],
    description: 'Complete silence, no speech',
  },

  /** Host only - host speaking, guest quiet */
  HOST_ONLY: {
    signals: [
      { hostLevel: 0.8, guestLevel: 0.0, duration: 5, startTime: 0 },
    ] as TestSignal[],
    description: 'Host speaking only',
  },

  /** Guest only - guest speaking, host quiet */
  GUEST_ONLY: {
    signals: [
      { hostLevel: 0.0, guestLevel: 0.7, duration: 5, startTime: 0 },
    ] as TestSignal[],
    description: 'Guest speaking only',
  },

  /** Overlapping speech - both speaking at once */
  OVERLAP: {
    signals: [
      { hostLevel: 0.6, guestLevel: 0.5, duration: 5, startTime: 0 },
    ] as TestSignal[],
    description: 'Both speaking (overlap)',
  },

  /** Short noise/acknowledgment - brief signal that should not trigger detection */
  SHORT_NOISE: {
    signals: [
      { hostLevel: 0.9, guestLevel: 0.0, duration: 0.5, startTime: 0 },
    ] as TestSignal[],
    description: 'Short noise/acknowledgment',
  },

  /** Start tolerance test - signal starts but must persist for tolerance */
  START_TOLERANCE: {
    signals: [
      { hostLevel: 0.5, guestLevel: 0.0, duration: 1, startTime: 0 }, // Only 1 second
    ] as TestSignal[],
    description: 'Signal too short for start tolerance',
  },

  /** End tolerance test - speech ends, then silence period test */
  END_TOLERANCE: {
    signals: [
      { hostLevel: 0.8, guestLevel: 0.0, duration: 3, startTime: 0 }, // 3 seconds of host
      { hostLevel: 0.0, guestLevel: 0.0, duration: 3, startTime: 3 }, // 3 seconds of silence after
    ] as TestSignal[],
    description: 'End tolerance - brief pause should not end speaker state',
  },

  /** Configurable thresholds - different sensitivity */
  HIGH_SENSITIVITY: {
    signals: [
      { hostLevel: 0.3, guestLevel: 0.0, duration: 5, startTime: 0 },
    ] as TestSignal[],
    description: 'Low level with default sensitivity (may not activate)',
  },

  /** LOW_SENSITIVITY: With increased sensitivity, lower levels activate */
  LOW_SENSITIVITY: {
    signals: [
      { hostLevel: 0.3, guestLevel: 0.0, duration: 5, startTime: 0 },
    ] as TestSignal[],
    description: 'Low level with high sensitivity (should activate)',
  },
};

/**
 * Helper to create a test signal with specific properties
 */
export function createTestSignal(
  hostLevel: number = 0,
  guestLevel: number = 0,
  duration: number = 1,
  startTime: number = 0
): TestSignal {
  return { hostLevel, guestLevel, duration, startTime };
}