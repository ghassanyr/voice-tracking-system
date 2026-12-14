/** One podcast question, entered on the setup screen. */
export interface Question {
  id: string;
  /** Shown on the session screen while the guest answers */
  text: string;
  /** Target guest time for this question, in whole minutes */
  suggestedAnswerDuration: number;
}
