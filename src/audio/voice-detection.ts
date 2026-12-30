/**
 * Voice-based detection strategy, for one channel that carries both voices.
 * Every block of sound is compared with the voice samples of the host and the guest. One block is too
 * short to be sure, so the comparison is averaged over the seconds around it, and the closer voice wins.
 * The start and stop waits come from the shared ToleranceFilter.
 *
 * - Each answer needs sound from both sides of the block, so it comes half a window late. The waits
 *   get the block's own time, so a speaker's start is still backdated correctly.
 * - It always picks one person. It cannot tell that both are speaking.
 */
import {
  audibleFromLevels,
  ToleranceFilter,
  type AudibleSpeaker,
  type ChannelSettings,
  type DetectionResult,
  type DetectionSettings,
  type Measurement,
  type SpeakerDetectionStrategy,
  type Tolerances,
  type VoiceValues,
} from '@/audio/detection';
import { mfccFit, pitchFit, type VoiceSamples } from '@/audio/voice-profile';

export type VoiceSettings = ChannelSettings &
  Pick<DetectionSettings, 'voiceWindowSeconds' | 'voiceMinSpeechSeconds' | 'voicePitchDifference'>;

/** One block of sound. The scores are above 0 for the guest and below 0 for the host, null for no speech. */
interface Block {
  time: number;
  /** How long the block is, in seconds */
  seconds: number;
  mfccScore: number | null;
  pitchScore: number | null;
}

export class VoiceBasedDetection implements SpeakerDetectionStrategy {
  private settings: VoiceSettings;
  private samples: VoiceSamples;
  private usePitch: boolean;
  private filter = new ToleranceFilter();
  readonly windowSeconds: number;
  /** The blocks that are still needed, oldest first. Those from `undecided` on have no answer yet. */
  private blocks: Block[] = [];
  private undecided = 0;
  private latest: Omit<DetectionResult, 'levels'> | null = null;

  constructor(settings: VoiceSettings, samples: VoiceSamples) {
    this.settings = settings;
    this.samples = samples;
    this.windowSeconds = settings.voiceWindowSeconds;
    this.usePitch = hasClearPitchDifference(samples, settings.voicePitchDifference);
  }

  detect({ levels, voice, seconds }: Measurement, tolerances: Tolerances, now: number): DetectionResult {
    if (voice) {
      this.blocks.push({ time: now, seconds: seconds ?? 0, ...this.score(levels[0], voice) });
      this.decide(tolerances, now - this.settings.voiceWindowSeconds / 2);
    } else {
      // No sound to compare, only levels per person (the test buttons)
      this.update(audibleFromLevels(levels, this.settings), tolerances, now);
    }
    if (this.latest) return { ...this.latest, levels };
    return { state: 'silence', stateStartTime: now, time: now, statePreserved: false, audible: 'none', levels };
  }

  reset(): void {
    this.filter.reset();
    this.blocks = [];
    this.undecided = 0;
    this.latest = null;
  }

  private score(level: number, { mfcc, pitchHz }: VoiceValues): Omit<Block, 'time' | 'seconds'> {
    if (level <= this.settings.ambientNoiseFloor || !mfcc) return { mfccScore: null, pitchScore: null };
    const { host, guest } = this.samples;
    return {
      mfccScore: mfccFit(guest, mfcc) - mfccFit(host, mfcc),
      pitchScore:
        this.usePitch && pitchHz !== null ? pitchFit(guest.pitch!, pitchHz) - pitchFit(host.pitch!, pitchHz) : null,
    };
  }

  /** Decides every block up to `until`: by then the sound after it is known as well */
  private decide(tolerances: Tolerances, until: number): void {
    const half = this.settings.voiceWindowSeconds / 2;
    while (this.undecided < this.blocks.length && this.blocks[this.undecided].time <= until) {
      const block = this.blocks[this.undecided];
      const oldest = this.blocks.findIndex((b) => b.time >= block.time - half);
      this.blocks.splice(0, oldest);
      this.undecided += 1 - oldest;
      this.update(this.whoIsAudible(block, half), tolerances, block.time);
    }
  }

  private whoIsAudible(block: Block, half: number): AudibleSpeaker {
    if (block.mfccScore === null) return 'none';
    const around = this.blocks.filter((b) => b.time <= block.time + half);
    const speech = around.filter((b) => b.mfccScore !== null);
    const speechSeconds = speech.reduce((sum, b) => sum + b.seconds, 0);
    if (speech.length === 0 || speechSeconds < this.settings.voiceMinSpeechSeconds) return 'none';
    const mfccScores = speech.map((b) => b.mfccScore!);
    const pitchScores = around.flatMap((b) => b.pitchScore ?? []);
    return average(mfccScores) + average(pitchScores) > 0 ? 'guest' : 'host';
  }

  private update(audible: AudibleSpeaker, tolerances: Tolerances, time: number): void {
    this.latest = { ...this.filter.update(audible, tolerances, time), audible, time };
  }
}

const average = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);

function hasClearPitchDifference({ host, guest }: VoiceSamples, minDifference: number): boolean {
  if (!host.pitch || !guest.pitch) return false;
  const spread = Math.sqrt((host.pitch.spread ** 2 + guest.pitch.spread ** 2) / 2);
  return Math.abs(host.pitch.mean - guest.pitch.mean) / spread > minDifference;
}
