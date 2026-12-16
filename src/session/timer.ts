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
 * Red once the duration is passed, yellow when `yellowRemainingSeconds` or less remain, else green.
 */
export function timerColor(elapsedMs: number, durationMs: number, yellowRemainingSeconds: number): TimerColor {
  if (elapsedMs > durationMs) return 'red';
  if (durationMs - elapsedMs <= yellowRemainingSeconds * 1000) return 'yellow';
  return 'green';
}
