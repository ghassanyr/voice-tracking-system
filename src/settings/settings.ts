/**
 * App settings, stored in settings.json in the project root.
 * settings.json is git-ignored, so these defaults are used for any key the file does not have.
 * To add a setting: add it to AppSettings and DEFAULT_SETTINGS. Existing settings.json files keep working.
 */
import type { DetectionSettings } from '@/audio/detection';

export interface AppSettings extends DetectionSettings {
  /** Share of a question's suggested duration that is shown green, from the start. 0.5 = first half. */
  greenFraction: number;
  /** The last N seconds before the suggested duration ends are shown red. Between green and red is yellow. */
  redLastSeconds: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  strategy: 'channel',
  micSensitivity: 1.0,
  startToleranceSeconds: 2.0,
  endToleranceSeconds: 2.0,
  ambientNoiseFloor: 0.01,
  greenFraction: 0.5,
  redLastSeconds: 60,
};
