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
   * @param openedAt When this question opened. A little before `now` when it opened on its own and
   *                 detection answers late. Speech since then counts for this question.
   * @param speaking Detection says the guest is speaking
   * @param blocked Paused, or the closing screen is showing
   * @param startHint When the guest really started speaking, as reported by detection.
   *                  Used to backdate the start, but never further back than `floor`.
   * @param endHint When the guest stopped speaking, as reported by detection. A little before `now`
   *                for a strategy that answers late.
   */
  update(
    index: number,
    openedAt: number,
    speaking: boolean,
    blocked: boolean,
    startHint: number | null,
    endHint: number | null,
    now: number
  ): void {
    if (this.floor === null) this.floor = now;

    if (index !== this.index) {
      this.stop(now);
      this.index = index;
      // Never before the last stop, so no speech counts for two questions
      this.floor = Math.max(this.floor, Math.min(openedAt, now));
    }

    if (this.blocked && !blocked) this.floor = now;
    this.blocked = blocked;

    if (blocked) {
      this.stop(now);
    } else if (!speaking) {
      this.stop(Math.min(endHint ?? now, now));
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

  /**
   * The time to show on screen for the current question. It is `lagMs` behind, as late as detection
   * answers, so a stop that detection reports late never makes the shown time go back.
   */
  shownMs(now: number, lagMs: number): number {
    const saved = this.savedMs.get(this.index) ?? 0;
    return this.runningSince === null ? saved : saved + Math.max(0, now - lagMs - this.runningSince);
  }

  private stop(at: number): void {
    if (this.runningSince === null) return;
    const end = Math.max(at, this.runningSince);
    this.savedMs.set(this.index, this.elapsedMs(end));
    this.runningSince = null;
    this.floor = end;
  }
}
