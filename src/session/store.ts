/**
 * Live state of the app: what detection says, the settings and where the session is.
 */
import { create } from 'zustand';
import type { AudibleSpeaker, DetectedState } from '@/audio/detection';
import { DEFAULT_SETTINGS, type AppSettings } from '@/settings/settings';

interface SessionState {
  speaker: DetectedState;
  /** Who the mics hear right now, before the start and stop delays */
  audible: AudibleSpeaker;
  /** When the guest really started speaking (performance.now() ms), as reported by detection */
  guestStartMs: number | null;
  /** When detection last said the guest is not speaking any more (performance.now() ms), after the stop wait */
  guestEndMs: number | null;
  /** Live levels, 0 to 1 */
  hostLevel: number;
  guestLevel: number;
  settings: AppSettings;
  questionCount: number;
  /** 0 .. questionCount - 1 is a question, questionCount is the closing screen */
  position: number;
  paused: boolean;
  /** Speech before this moment is not about the current question: its start, or the end of a pause (performance.now() ms) */
  countFromMs: number;
  /**
   * The host opens the session: guest time only counts once the host has talked for the start wait,
   * or has moved on to another question.
   */
  waitingForHost: boolean;
  /** The guest has answered this question since countFromMs, so the host may move on by talking (autoAdvance) */
  guestAnswered: boolean;
  /**
   * Seconds of sound the detection strategy looks at for one decision, in ms (0: it answers at once).
   * Its answers come half of this late.
   */
  detectionWindowMs: number;

  /** @param timeMs The moment this answer is about */
  setDetection: (speaker: DetectedState, stateStartMs: number, audible: AudibleSpeaker, timeMs: number) => void;
  setLevels: (hostLevel: number, guestLevel: number) => void;
  setSettings: (settings: AppSettings) => void;
  setDetectionWindow: (ms: number) => void;
  startSession: (questionCount: number) => void;
  goNext: () => void;
  goPrevious: () => void;
  togglePause: () => void;
}

/** With a start wait of 0 any speech is enough, but there must be some */
const isLongEnough = (talkedMs: number, seconds: number) => talkedMs > 0 && talkedMs >= seconds * 1000;

/** What changes together when a question opens, or goes on after a pause */
const openQuestion = (position: number, startMs: number) => ({ position, countFromMs: startMs, guestAnswered: false });

export const useSessionStore = create<SessionState>()((set) => ({
  speaker: 'silence',
  audible: 'none',
  guestStartMs: null,
  guestEndMs: null,
  hostLevel: 0,
  guestLevel: 0,
  settings: DEFAULT_SETTINGS,
  questionCount: 0,
  position: 0,
  paused: false,
  countFromMs: 0,
  waitingForHost: false,
  guestAnswered: false,
  detectionWindowMs: 0,

  setDetection: (speaker, stateStartMs, audible, timeMs) =>
    set((s) => {
      const { startToleranceSeconds, autoAdvance, autoAdvanceSeconds } = s.settings;
      // How long the confirmed person has talked on this question. 0 while someone else is heard.
      const talkedMs = speaker === audible ? timeMs - Math.max(stateStartMs, s.countFromMs) : 0;

      if (speaker === 'guest') {
        // The end of the previous answer is no answer to this question. A strategy that looks at a window of
        // sound can hear it for up to that window longer, so speech that began before this question has to go
        // on for longer. 0 for a strategy that answers at once.
        const extraSeconds = stateStartMs < s.countFromMs ? s.detectionWindowMs / 1000 : 0;
        const answers =
          !s.paused && !s.waitingForHost && isLongEnough(talkedMs, startToleranceSeconds + extraSeconds);
        return { speaker, audible, guestStartMs: stateStartMs, guestAnswered: s.guestAnswered || answers };
      }

      // From here on it is the host or silence, and silence has talked for 0
      const heard = {
        speaker,
        audible,
        guestEndMs: s.speaker === 'guest' ? timeMs : s.guestEndMs,
        waitingForHost: s.waitingForHost && !isLongEnough(talkedMs, startToleranceSeconds),
      };
      // The last question is always ended by hand, because the closing screen also pauses the recording
      const moveOn =
        autoAdvance === 'on' &&
        !s.paused &&
        s.guestAnswered &&
        s.position < s.questionCount - 1 &&
        isLongEnough(talkedMs, autoAdvanceSeconds);
      return moveOn ? { ...heard, ...openQuestion(s.position + 1, timeMs) } : heard;
    }),
  setLevels: (hostLevel, guestLevel) => set({ hostLevel, guestLevel }),
  setSettings: (settings) => set({ settings }),
  setDetectionWindow: (detectionWindowMs) => set({ detectionWindowMs }),
  startSession: (questionCount) =>
    set({ questionCount, paused: false, waitingForHost: true, ...openQuestion(0, performance.now()) }),
  goNext: () =>
    set((s) =>
      s.position < s.questionCount
        ? { waitingForHost: false, ...openQuestion(s.position + 1, performance.now()) }
        : s
    ),
  goPrevious: () => set((s) => (s.position > 0 ? openQuestion(s.position - 1, performance.now()) : s)),
  togglePause: () =>
    set((s) => (s.paused ? { paused: false, ...openQuestion(s.position, performance.now()) } : { paused: true })),
}));
