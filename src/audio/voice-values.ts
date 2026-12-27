/**
 * Turns a short block of sound into the values that tell two voices apart:
 * - pitch (pitchy): how high the voice is,
 * - MFCCs (Meyda): the character of the voice, which can also differ between two people with the same pitch.
 */
import Meyda from 'meyda';
import { PitchDetector } from 'pitchy';
import type { VoiceValues } from '@/audio/detection';

/** pitchy must be at least this sure (0 to 1), otherwise the block has no clear pitch */
const MIN_CLARITY = 0.9;
/** The range of a speaking voice. A pitch outside it is a measuring mistake or not a voice. */
const MIN_PITCH_HZ = 60;
const MAX_PITCH_HZ = 400;
/** The usual number of MFCCs for speech. The first one is left out, see below. */
const MFCC_COUNT = 13;
/** Average loudness below which a block is digital silence, with nothing to measure */
const SILENCE = 1e-5;

let pitchDetector: PitchDetector<Float32Array> | null = null;

/** @param samples One block of one channel. Its length must be a power of 2. */
export function measureVoice(samples: Float32Array, sampleRate: number): VoiceValues {
  const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  if (loudness < SILENCE) return { pitchHz: null, mfcc: null };

  if (pitchDetector?.inputLength !== samples.length) {
    pitchDetector = PitchDetector.forFloat32Array(samples.length);
  }
  const [hz, clarity] = pitchDetector.findPitch(samples, sampleRate);
  const clear = clarity >= MIN_CLARITY && hz >= MIN_PITCH_HZ && hz <= MAX_PITCH_HZ;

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
