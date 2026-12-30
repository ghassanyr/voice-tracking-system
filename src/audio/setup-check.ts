/**
 * Recognises how the two voices arrive from one device, from how loud its two sides are while the
 * host talks and while the guest talks. The layout decides the detection strategy.
 */
import type { AppSettings } from '@/settings/settings';

/** How loud the left and the right channel are in one short block. Not cut off at 1, see connectSideLevels. */
export type SideLevels = [left: number, right: number];
type Side = 'left' | 'right';

export type SetupResult =
  /** Each person has their own channel. Swapped: the host is on the right. */
  | { layout: 'separate'; swapped: boolean }
  /** Two channels, and both voices are on both of them */
  | { layout: 'same-sound' }
  | { layout: 'one-channel' }
  /**
   * Two channels, and one of them carries no voice. Most likely a microphone is off, so no strategy is
   * chosen: the user checks the microphones and tries again, or chooses the input by hand.
   */
  | { layout: 'silent-side'; side: Side }
  /** No speech from one of them, or the two people do not fit any of the above */
  | { layout: 'unclear' };

/** The strategy that can work with each layout. null: the user has to choose. */
export const STRATEGY_FOR_LAYOUT: Record<SetupResult['layout'], AppSettings['strategy'] | null> = {
  separate: 'channel',
  'same-sound': 'voice',
  'one-channel': 'voice',
  'silent-side': null,
  unclear: null,
};

/** Whether someone is talking in this block, on either side, louder than the room */
export function hasSpeech(sides: SideLevels, ambientNoiseFloor: number): boolean {
  return Math.max(...sides) > ambientNoiseFloor;
}

/** The average level of each side while one person talks. null when there is no speech. */
function averageSpeech(blocks: SideLevels[], ambientNoiseFloor: number): SideLevels | null {
  const speech = blocks.filter((sides) => hasSpeech(sides, ambientNoiseFloor));
  if (speech.length === 0) return null;
  const average = (side: 0 | 1) => speech.reduce((sum, sides) => sum + sides[side], 0) / speech.length;
  return [average(0), average(1)];
}

/** The side that is `ratio` times louder than the other, or null when neither is */
function clearlyLouder([left, right]: SideLevels, ratio: number): Side | null {
  if (left >= right * ratio) return 'left';
  if (right >= left * ratio) return 'right';
  return null;
}

/**
 * @param channelCount How many channels the device or file has
 * @param hostTalking The blocks measured while only the host talks
 * @param guestTalking The same for the guest
 *
 * `setupCheckRatio` is lower than the channel strategy's own `bleedRatio`. That one judges each short
 * block. This one judges the average, and echo in a room brings the average of two separate microphones
 * down to 2 or 3 while the channel strategy still works well.
 */
export function recogniseSetup(
  channelCount: number,
  hostTalking: SideLevels[],
  guestTalking: SideLevels[],
  { ambientNoiseFloor, setupCheckRatio }: Pick<AppSettings, 'ambientNoiseFloor' | 'setupCheckRatio'>
): SetupResult {
  if (channelCount < 2) return { layout: 'one-channel' };

  const host = averageSpeech(hostTalking, ambientNoiseFloor);
  const guest = averageSpeech(guestTalking, ambientNoiseFloor);
  if (!host || !guest) return { layout: 'unclear' };

  // Before the comparison: a silent side makes the other one clearly louder for both people
  if (Math.max(host[0], guest[0]) <= ambientNoiseFloor) return { layout: 'silent-side', side: 'left' };
  if (Math.max(host[1], guest[1]) <= ambientNoiseFloor) return { layout: 'silent-side', side: 'right' };

  const hostSide = clearlyLouder(host, setupCheckRatio);
  const guestSide = clearlyLouder(guest, setupCheckRatio);
  if (!hostSide && !guestSide) return { layout: 'same-sound' };
  if (hostSide && guestSide && hostSide !== guestSide) return { layout: 'separate', swapped: hostSide === 'right' };
  return { layout: 'unclear' };
}
