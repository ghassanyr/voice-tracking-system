/**
 * What the voice strategy learns from one person's voice sample, and how well a block of sound
 * fits that person. A profile holds averages and spreads only, no audio.
 */
import type { DetectionSettings, Measurement } from '@/audio/detection';

/** The settings a voice sample is learned with */
export type LearnSettings = Pick<
  DetectionSettings,
  'ambientNoiseFloor' | 'voiceMinSampleSeconds' | 'voiceMinPitchSeconds' | 'voiceMinPitchSpread'
>;

export interface VoiceProfile {
  /** The average MFCCs of this voice */
  mfccMean: number[];
  /**
   * How much the MFCCs normally vary, and which of them vary together: the lower triangle of the
   * Cholesky factor of their covariance.
   */
  mfccSpread: number[][];
  /** Average and spread in semitones. null when the sample has too little clear pitch. */
  pitch: { mean: number; spread: number } | null;
}

/** The two people the voice strategy tells apart */
export interface VoiceSamples {
  host: VoiceProfile;
  guest: VoiceProfile;
}

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Steps of equal size for the ear, so high and low voices are compared fairly */
const semitones = (hz: number) => 12 * Math.log2(hz / 100);

/** Whether someone is talking in this block, louder than the room */
export function isSpeech({ levels, voice }: Measurement, ambientNoiseFloor: number): boolean {
  return levels[0] > ambientNoiseFloor && !!voice?.mfcc;
}

const secondsOf = (blocks: Measurement[]) => blocks.reduce((sum, block) => sum + (block.seconds ?? 0), 0);

/** Learns a voice from the blocks of its sample. null when there is too little speech in it. */
export function learnVoice(sample: Measurement[], settings: LearnSettings): VoiceProfile | null {
  const speechBlocks = sample.filter((block) => isSpeech(block, settings.ambientNoiseFloor));
  if (speechBlocks.length === 0 || secondsOf(speechBlocks) < settings.voiceMinSampleSeconds) return null;
  const speech = speechBlocks.map((block) => block.voice!);

  const rows = speech.map((v) => v.mfcc!);
  const mfccMean = rows[0].map((_, i) => average(rows.map((row) => row[i])));

  const pitchBlocks = speechBlocks.filter((block) => block.voice!.pitchHz !== null);
  const pitches = pitchBlocks.map((block) => semitones(block.voice!.pitchHz!));
  let pitch: VoiceProfile['pitch'] = null;
  if (pitches.length > 0 && secondsOf(pitchBlocks) >= settings.voiceMinPitchSeconds) {
    const mean = average(pitches);
    const spread = Math.sqrt(average(pitches.map((p) => (p - mean) ** 2)));
    pitch = { mean, spread: Math.max(settings.voiceMinPitchSpread, spread) };
  }
  return { mfccMean, mfccSpread: learnSpread(rows, mfccMean), pitch };
}

/** Cholesky factor of the covariance of the rows */
function learnSpread(rows: number[][], mean: number[]): number[][] {
  const factor = mean.map(() => mean.map(() => 0));
  for (let i = 0; i < mean.length; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = average(rows.map((row) => (row[i] - mean[i]) * (row[j] - mean[j])));
      // A little extra, so the factor always exists. Not a tuning value: it only keeps the numbers stable.
      if (i === j) sum = sum * 1.02 + 1e-3;
      for (let k = 0; k < j; k++) sum -= factor[i][k] * factor[j][k];
      factor[i][j] = i === j ? Math.sqrt(sum) : sum / factor[j][j];
    }
  }
  return factor;
}

/** How well the MFCCs fit this voice (log likelihood without its constant part). Higher is better. */
export function mfccFit({ mfccMean, mfccSpread }: VoiceProfile, mfcc: number[]): number {
  const steps: number[] = []; // distance from the average, in normal variations of this voice
  let fit = 0;
  for (let i = 0; i < mfcc.length; i++) {
    let rest = mfcc[i] - mfccMean[i];
    for (let k = 0; k < i; k++) rest -= mfccSpread[i][k] * steps[k];
    steps[i] = rest / mfccSpread[i][i];
    fit -= steps[i] ** 2 / 2 + Math.log(mfccSpread[i][i]);
  }
  return fit;
}

/** Same as mfccFit, for the pitch */
export function pitchFit({ mean, spread }: NonNullable<VoiceProfile['pitch']>, hz: number): number {
  return -(((semitones(hz) - mean) / spread) ** 2) / 2 - Math.log(spread);
}
