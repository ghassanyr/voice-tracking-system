/**
 * The voice samples of the host and the guest, which the voice strategy needs before it can start.
 * A sample comes from the microphone or from a file. Only what was learned from it is kept, as
 * numbers in this browser tab: no audio is stored, and a reload clears the samples.
 */
import React from 'react';
import type { Measurement } from '@/audio/detection';
import { measureMixedFile } from '@/audio/level-input';
import type { Role } from '@/audio/use-audio-input';
import { isSpeech, learnVoice, type VoiceProfile } from '@/audio/voice-profile';
import { useSessionStore } from '@/session/store';

export interface VoiceSample {
  profile: VoiceProfile;
  /** Seconds of speech it was learned from */
  seconds: number;
  /** The microphone or file it came from */
  source: string;
}

/** The sample being taken right now */
export interface SampleProgress {
  role: Role;
  from: 'mic' | 'file';
  /** Whole seconds of speech so far */
  seconds: number;
}

const TOO_LITTLE_SPEECH = 'Yeterli konuşma bulunamadı. Daha uzun bir örnek gerekli.';

export function useVoiceSamples() {
  const [samples, setSamples] = React.useState<Record<Role, VoiceSample | null>>({ host: null, guest: null });
  const [progress, setProgress] = React.useState<SampleProgress | null>(null);
  const [error, setError] = React.useState<{ role: Role; message: string } | null>(null);
  /** The blocks with speech collected so far. A ref, so audio callbacks never read stale state. */
  const takingRef = React.useRef<{ role: Role; source: string; speech: Measurement[]; seconds: number } | null>(null);

  /** Stops the sample being taken. A finished sample of the same person stays. */
  const cancel = () => {
    takingRef.current = null;
    setProgress(null);
  };

  const begin = (role: Role, from: SampleProgress['from'], source: string) => {
    const taking = { role, source, speech: [], seconds: 0 };
    takingRef.current = taking;
    setProgress({ role, from, seconds: 0 });
    setError(null);
    return taking;
  };

  const fail = (role: Role, message: string) => {
    cancel();
    setError({ role, message });
  };

  const finish = () => {
    const taking = takingRef.current;
    if (!taking) return;
    const { role, source, speech, seconds } = taking;
    const profile = learnVoice(speech, useSessionStore.getState().settings.ambientNoiseFloor);
    if (!profile) return fail(role, TOO_LITTLE_SPEECH);
    cancel();
    setSamples((prev) => ({ ...prev, [role]: { profile, seconds, source } }));
  };

  /** Adds one block of sound. Pauses do not count, and the sample ends once it has enough speech. */
  const add = (measurement: Measurement, blockSeconds: number) => {
    const taking = takingRef.current;
    const { ambientNoiseFloor, voiceSampleSeconds } = useSessionStore.getState().settings;
    if (!taking || !isSpeech(measurement, ambientNoiseFloor)) return;

    taking.speech.push(measurement);
    taking.seconds += blockSeconds;
    if (taking.seconds >= voiceSampleSeconds) return finish();
    const seconds = Math.floor(taking.seconds);
    setProgress((p) => (p && p.seconds !== seconds ? { ...p, seconds } : p));
  };

  /** Takes a sample from a file. It is measured at once, without playing it. */
  const takeFromFile = async (role: Role, file: File, getContext: () => Promise<AudioContext>) => {
    const taking = begin(role, 'file', file.name);
    const isCurrent = () => takingRef.current === taking;
    try {
      const ctx = await getContext();
      const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
      const { micSensitivity } = useSessionStore.getState().settings;
      await measureMixedFile(buffer, micSensitivity, (measurement, blockSeconds) => {
        if (isCurrent()) add(measurement, blockSeconds);
        return isCurrent(); // false once there is enough speech, or when it was cancelled
      });
      if (isCurrent()) finish(); // the file ended first: use the speech it has
    } catch (err) {
      console.error('Could not read the voice sample file', err);
      if (isCurrent()) fail(role, 'Ses dosyası okunamadı.');
    }
  };

  return { samples, progress, error, begin, add, cancel, takeFromFile };
}
