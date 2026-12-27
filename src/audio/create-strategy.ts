/**
 * Picks the detection strategy from the settings.
 */
import { ChannelBasedDetection, type DetectionSettings, type SpeakerDetectionStrategy } from '@/audio/detection';
import { VoiceBasedDetection, type VoiceSettings } from '@/audio/voice-detection';
import type { VoiceSamples } from '@/audio/voice-profile';

/** @returns null when the voice strategy is chosen and a voice sample is missing: it cannot start without them */
export function createDetectionStrategy(
  settings: VoiceSettings & Pick<DetectionSettings, 'strategy'>,
  samples: VoiceSamples | null
): SpeakerDetectionStrategy | null {
  if (settings.strategy === 'channel') return new ChannelBasedDetection(settings);
  return samples && new VoiceBasedDetection(settings, samples);
}
