/**
 * The setup check: the host talks for a few seconds, then the guest, and the app says how their
 * voices arrive (see setup-check.ts). It only listens and answers, use-audio-input.ts uses the answer.
 */
import React from 'react';
import { hasSpeech, recogniseSetup, type SetupResult, type SideLevels } from '@/audio/setup-check';
import type { Role } from '@/audio/use-audio-input';
import { useSessionStore } from '@/session/store';

export interface SetupCheck {
  /** A person's name while the check listens to them. host-done: waiting for the guest's turn to be started. */
  step: 'idle' | 'starting' | 'host' | 'host-done' | 'guest';
  /** Seconds of speech from the person talking now */
  seconds: number;
  /** The last finished check. Stays until another one starts. */
  result: SetupResult | null;
  error: string | null;
}

const IDLE: SetupCheck = { step: 'idle', seconds: 0, result: null, error: null };

export function useSetupCheck() {
  const [check, setCheck] = React.useState<SetupCheck>(IDLE);
  /** The running check. A ref, so audio callbacks never read stale state. */
  const runRef = React.useRef<{ listeningTo: Role | null; seconds: number; speech: Record<Role, SideLevels[]> } | null>(null);

  /** Starts a new check and forgets the last answer. Listening begins with listenTo. */
  const start = () => {
    runRef.current = { listeningTo: null, seconds: 0, speech: { host: [], guest: [] } };
    setCheck({ ...IDLE, step: 'starting' });
  };

  const listenTo = (role: Role) => {
    if (!runRef.current) return;
    runRef.current.listeningTo = role;
    runRef.current.seconds = 0;
    setCheck({ ...IDLE, step: role });
  };

  /** Ends the check with an answer. One channel needs no speech, so that can be right at the start. */
  const finish = (channelCount: number): SetupResult | null => {
    const run = runRef.current;
    if (!run) return null;
    runRef.current = null;
    const result = recogniseSetup(channelCount, run.speech.host, run.speech.guest, useSessionStore.getState().settings);
    setCheck({ ...IDLE, result });
    return result;
  };

  /** Stops the running check. The answer of a finished one stays. */
  const cancel = () => {
    runRef.current = null;
    setCheck((c) => ({ ...c, step: 'idle', seconds: 0 }));
  };

  /** Stops the running check and forgets the last answer too, for example because another device was chosen */
  const reset = (error: string | null = null) => {
    runRef.current = null;
    setCheck({ ...IDLE, error });
  };

  /**
   * Adds one block of sound. Pauses do not count, and each person's turn ends once they have talked enough.
   * @returns the answer when that was the last block the check needed
   */
  const add = (sides: SideLevels, blockSeconds: number): SetupResult | null => {
    const run = runRef.current;
    const { ambientNoiseFloor, setupCheckSeconds } = useSessionStore.getState().settings;
    if (!run?.listeningTo || !hasSpeech(sides, ambientNoiseFloor)) return null;

    run.speech[run.listeningTo].push(sides);
    run.seconds += blockSeconds;
    if (run.seconds >= setupCheckSeconds) {
      if (run.listeningTo === 'guest') return finish(2);
      run.listeningTo = null;
      setCheck({ ...IDLE, step: 'host-done' });
      return null;
    }
    const seconds = Math.floor(run.seconds * 10) / 10; // the screen shows tenths
    setCheck((c) => (c.seconds === seconds ? c : { ...c, seconds }));
    return null;
  };

  const isRunning = () => runRef.current !== null;

  return { check, start, listenTo, finish, cancel, reset, add, isRunning };
}
