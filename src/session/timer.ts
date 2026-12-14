export type TimerColor = 'green' | 'yellow' | 'red';

/** 65000 -> "01:05". Minutes keep counting past 59. */
export function formatTime(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Color of the timer box.
 * Green for the first `greenFraction` of the duration, red for the last `redLastSeconds`,
 * yellow in between. Stays red after the duration is passed.
 * If the question is too short for yellow, red starts where green ends.
 */
export function timerColor(
  elapsedMs: number,
  durationMs: number,
  greenFraction: number,
  redLastSeconds: number
): TimerColor {
  const greenEnd = durationMs * greenFraction;
  const redStart = Math.max(durationMs - redLastSeconds * 1000, greenEnd);
  if (elapsedMs < greenEnd) return 'green';
  if (elapsedMs < redStart) return 'yellow';
  return 'red';
}
