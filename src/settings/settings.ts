/**
 * App settings, stored in settings.json in the project root.
 * settings.json is git-ignored, so these defaults are used for any key the file does not have.
 * To add a setting: add it to AppSettings and DEFAULT_SETTINGS. Existing settings.json files keep working.
 * To show it on the settings page, also add one entry to SETTING_FIELDS in setting-fields.ts.
 */
import type { DetectionSettings } from '@/audio/detection';

export interface AppSettings extends DetectionSettings {
  /** The timer turns yellow when this many seconds or fewer remain before the target, and red after it. */
  yellowRemainingSeconds: number;
  /** Move to the next question on its own when the host talks for a while after the guest's answer */
  autoAdvance: 'on' | 'off';
  /** How long the host must talk for that, in seconds. Never shorter than the start wait. */
  autoAdvanceSeconds: number;
  /** Seconds of speech the setup check needs from each person */
  setupCheckSeconds: number;
  /** The setup check calls the two sides separate when each person is this many times louder on their own side */
  setupCheckRatio: number;
  /** How long the room-noise measurement listens, in seconds */
  noiseMeasureSeconds: number;
  /** The noise floor is set to the measured room noise times this */
  noiseFloorMultiplier: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  strategy: 'channel',
  micSensitivity: 1.0,
  startToleranceSeconds: 2.0,
  endToleranceSeconds: 2.0,
  ambientNoiseFloor: 0.01,
  bleedRatio: 3,
  maxSpeechGapSeconds: 0.5,
  voiceSampleSeconds: 60,
  voiceWindowSeconds: 3,
  voiceMinSpeechSeconds: 0.25,
  voicePitchDifference: 1.5,
  voicePitchClarity: 0.9,
  voicePitchMinHz: 60,
  voicePitchMaxHz: 400,
  voiceMinSampleSeconds: 5,
  voiceMinPitchSeconds: 1,
  voiceMinPitchSpread: 1,
  yellowRemainingSeconds: 30,
  autoAdvance: 'off',
  autoAdvanceSeconds: 3,
  setupCheckSeconds: 3,
  setupCheckRatio: 2,
  noiseMeasureSeconds: 3,
  noiseFloorMultiplier: 3,
};
