/**
 * Turns a short block of sound into the values that tell two voices apart:
 * - pitch (pitchy): how high the voice is,
 * - MFCCs (Meyda): the character of the voice, which can also differ between two people with the same pitch.
 */
import Meyda from 'meyda';
import { PitchDetector } from 'pitchy';
import type { DetectionSettings, VoiceValues } from '@/audio/detection';

/** The settings a block is measured with */
export type PitchSettings = Pick<DetectionSettings, 'voicePitchClarity' | 'voicePitchMinHz' | 'voicePitchMaxHz'>;

/**
 * The usual number of MFCCs for speech. The first one is left out, see below. Not a setting: a voice
 * sample learned with another number could not be compared any more.
 */
const MFCC_COUNT = 13;
/** Average loudness below which a block is digital silence, with nothing to measure. Not a tuning value. */
const SILENCE = 1e-5;

let pitchDetector: PitchDetector<Float32Array> | null = null;

/** @param samples One block of one channel. Its length must be a power of 2. */
export function measureVoice(samples: Float32Array, sampleRate: number, settings: PitchSettings): VoiceValues {
  const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  if (loudness < SILENCE) return { pitchHz: null, mfcc: null };

  if (pitchDetector?.inputLength !== samples.length) {
    pitchDetector = PitchDetector.forFloat32Array(samples.length);
  }
  const [hz, clarity] = pitchDetector.findPitch(samples, sampleRate);
  const clear =
    clarity >= settings.voicePitchClarity && hz >= settings.voicePitchMinHz && hz <= settings.voicePitchMaxHz;

  Meyda.bufferSize = samples.length;
  Meyda.sampleRate = sampleRate;
  Meyda.numberOfMFCCCoefficients = MFCC_COUNT;
  // MFCCs change with loudness, so every block is brought to the same loudness first. Otherwise
  // someone who leans away from the mic would look like another person.
  const even = samples.map((x) => x / loudness);
  const mfcc = Meyda.extract(['mfcc'], even)?.mfcc;

  return {
    pitchHz: clear ? hz : null,
    mfcc: mfcc ? mfcc.slice(1) : null, // the first one is loudness itself
  };
}
