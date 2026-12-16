/**
 * Stopwatch that keeps one time per question.
 * - Counts only while the guest is speaking and it is not blocked (paused or closing screen).
 *   Speech during a blocked time is never counted, also not by backdating.
 * - Switching questions saves the current question's time. A question you come back to
 *   continues from its saved time. A question not visited yet starts at 0.
 * All times are performance.now() milliseconds.
 */
export class QuestionStopwatch {
  private savedMs = new Map<number, number>();
  private index = 0;
  private runningSince: number | null = null;
  /** Earliest moment a new run may start from: session start, last stop, unblock or question switch. */
  private floor: number | null = null;
  private blocked = false;

  /**
   * Bring the stopwatch in line with the screen.
   * @param speaking Detection says the guest is speaking
   * @param blocked Paused, or the closing screen is showing
   * @param startHint When the guest really started speaking, as reported by detection.
   *                  Used to backdate the start, but never further back than `floor`.
   */
  update(index: number, speaking: boolean, blocked: boolean, startHint: number | null, now: number): void {
    if (this.floor === null) this.floor = now;

    if (index !== this.index) {
      this.stop(now);
      this.index = index;
      this.floor = now;
    }

    if (this.blocked && !blocked) this.floor = now;
    this.blocked = blocked;

    if (!speaking || blocked) {
      this.stop(now);
    } else if (this.runningSince === null) {
      const usable = startHint !== null && startHint <= now;
      this.runningSince = usable ? Math.max(startHint, this.floor) : now;
    }
  }

  /** Sets the current question's time back to 0. If it is running, it keeps counting from now. */
  resetCurrent(now: number): void {
    this.savedMs.set(this.index, 0);
    if (this.runningSince !== null) this.runningSince = now;
    this.floor = now;
  }

  /** Total guest time for a question (default: the current one). */
  elapsedMs(now: number, index: number = this.index): number {
    const saved = this.savedMs.get(index) ?? 0;
    const live = index === this.index && this.runningSince !== null ? now - this.runningSince : 0;
    return saved + live;
  }

  private stop(now: number): void {
    if (this.runningSince === null) return;
    this.savedMs.set(this.index, this.elapsedMs(now));
    this.runningSince = null;
    this.floor = now;
  }
}
