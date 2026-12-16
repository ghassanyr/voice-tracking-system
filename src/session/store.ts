/**
 * Live state of the app: what detection says, the settings and where the session is.
 */
import { create } from 'zustand';
import type { DetectedState } from '@/audio/detection';
import { DEFAULT_SETTINGS, type AppSettings } from '@/settings/settings';

interface SessionState {
  speaker: DetectedState;
  /** When the guest really started speaking (performance.now() ms), as reported by detection */
  guestStartMs: number | null;
  /** Live levels, 0 to 1 */
  hostLevel: number;
  guestLevel: number;
  settings: AppSettings;
  /** 0 .. questions - 1 is a question, questions is the closing screen */
  position: number;
  paused: boolean;

  setDetection: (speaker: DetectedState, stateStartMs: number) => void;
  setLevels: (hostLevel: number, guestLevel: number) => void;
  setSettings: (settings: AppSettings) => void;
  startSession: () => void;
  goNext: (questionCount: number) => void;
  goPrevious: () => void;
  togglePause: () => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  speaker: 'silence',
  guestStartMs: null,
  hostLevel: 0,
  guestLevel: 0,
  settings: DEFAULT_SETTINGS,
  position: 0,
  paused: false,

  setDetection: (speaker, stateStartMs) =>
    set(speaker === 'guest' ? { speaker, guestStartMs: stateStartMs } : { speaker }),
  setLevels: (hostLevel, guestLevel) => set({ hostLevel, guestLevel }),
  setSettings: (settings) => set({ settings }),
  startSession: () => set({ position: 0, paused: false }),
  goNext: (questionCount) => set((s) => ({ position: Math.min(s.position + 1, questionCount) })),
  goPrevious: () => set((s) => ({ position: Math.max(s.position - 1, 0) })),
  togglePause: () => set((s) => ({ paused: !s.paused })),
}));
