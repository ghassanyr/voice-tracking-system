'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useAudioInput, type Role, type Slot, type TestMode } from '@/audio/use-audio-input';
import type { Question } from '@/session/types';
import { useSessionStore } from '@/session/store';
import SessionScreen, { type TestSpeaker } from '@/components/SessionScreen';
import FileTestControls from '@/components/FileTestControls';
import SettingsButton from '@/components/SettingsButton';
import SpeakerBoxes from '@/components/SpeakerBoxes';
import { PodcastRecorder, type RecordingStatus } from '@/recording/podcast-recorder';

// Browser only: the setup screen reads its saved draft from localStorage on first render
const SetupScreen = dynamic(() => import('@/components/SetupScreen'), { ssr: false });

const SESSION_TEST_MODES: Record<TestSpeaker, Exclude<TestMode, 'none'>> = {
  host: 'host-hold',
  guest: 'guest-hold',
  silence: 'silence-hold',
};

// Shared dark-mode friendly classes
const selectCls =
  'rounded border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 ' +
  'focus:outline-none focus:ring-2 focus:ring-blue-500 ' +
  'dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:[color-scheme:dark]';
const optionCls = 'bg-white text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100';
const smallBtnCls =
  'rounded border border-zinc-300 px-3 py-1 text-sm text-blue-600 hover:bg-zinc-100 disabled:cursor-not-allowed ' +
  'disabled:opacity-50 dark:border-zinc-600 dark:text-blue-400 dark:hover:bg-zinc-700';
const cardCls = 'w-full max-w-3xl rounded-2xl border border-zinc-200 p-6 dark:border-zinc-700';

const STATUS_TEXT = { idle: 'Kapalı', starting: 'Başlatılıyor…', active: 'Açık', error: 'Hata' };
const MIC_LABEL: Record<Slot, string> = { host: 'Sunucu mikrofonu', guest: 'Konuk mikrofonu', device: 'Cihaz' };

export default function Home() {
  const input = useAudioInput();

  // Session: setup screen first, then the session screen
  const [view, setView] = React.useState<'setup' | 'session'>('setup');
  const [podcast, setPodcast] = React.useState<{ title: string; questions: Question[] } | null>(null);

  // Session recording: audio and guest times go into the podcast's folder
  const recorderRef = React.useRef<PodcastRecorder | null>(null);
  const [recording, setRecording] = React.useState<RecordingStatus>({ state: 'idle' });
  React.useEffect(() => () => recorderRef.current?.stop(), []);

  const { tracking, testMode, startTest, stopTest, canStart, isBusy, microphones } = input;
  const fileTest = { file: input.file, onPick: input.pickFile, onRestart: input.playFile, onStop: input.stopFile };

  // Is anything feeding detection for this person: their mic, a test file or a test button
  const isListening = (role: Role) =>
    testMode !== 'none' ||
    input.file.active ||
    (tracking && input.status[input.inputMode === 'one-device' ? 'device' : role].state === 'active');
  const listening = { host: isListening('host'), guest: isListening('guest') };

  // ---------- UI helpers ----------
  const renderMicSelect = (slot: Slot) => {
    const value = input.selected[slot]?.deviceId || '';
    const otherId = slot === 'device' ? undefined : input.selected[slot === 'host' ? 'guest' : 'host']?.deviceId;
    const st = input.status[slot];

    return (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label className="flex flex-col gap-1 text-sm">
          {MIC_LABEL[slot]}
          <select value={value} onChange={(e) => input.selectMic(slot, e.target.value)} className={selectCls}>
            <option value="" className={optionCls}>Mikrofon seçin</option>
            {microphones.map((mic) => (
              <option key={mic.deviceId} value={mic.deviceId} disabled={mic.deviceId === otherId} className={optionCls}>
                {mic.label}
              </option>
            ))}
          </select>
        </label>
        <div className="text-xs">
          <span
            className={
              st.state === 'error'
                ? 'text-red-500'
                : st.state === 'active'
                ? 'text-green-600 dark:text-green-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }
          >
            {STATUS_TEXT[st.state]}
          </span>
          {st.error && <span className="ml-2 text-red-500">{st.error}</span>}
        </div>
      </div>
    );
  };

  // ---------- Session ----------
  const startSession = (title: string, questions: Question[]) => {
    useSessionStore.getState().startSession();
    // The session needs the chosen mics, so start listening if that was not done by hand.
    // A test file that is still playing is left alone.
    if (!tracking && !input.file.playing && canStart) input.startTracking();
    setPodcast({ title, questions });
    setView('session');

    recorderRef.current?.stop();
    const recorder = new PodcastRecorder(setRecording);
    recorderRef.current = recorder;
    recorder.start({ title, questions }, input.getRecordingStream);
  };

  const onProgress = React.useCallback((guestMs: number[], finished: boolean) => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorder.saveProgress(guestMs, finished);
    if (finished) recorder.pause();
    else recorder.resume();
  }, []);

  if (view === 'session' && podcast) {
    const activeTest =
      (Object.keys(SESSION_TEST_MODES) as TestSpeaker[]).find((s) => SESSION_TEST_MODES[s] === testMode) ?? null;
    return (
      <>
        <SettingsButton />
        <SessionScreen
          title={podcast.title}
          questions={podcast.questions}
          listening={listening}
          recording={recording}
          onProgress={onProgress}
          test={
            tracking
              ? undefined
              : { active: activeTest, onSelect: (s) => startTest(SESSION_TEST_MODES[s]), file: fileTest }
          }
        />
      </>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 p-8 text-zinc-700 dark:text-zinc-300">
      <SettingsButton />
      <header className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">Voice Tracking System</h1>
        <p className="mt-1 text-lg text-zinc-600 dark:text-zinc-400">Podcast konukları için süre takibi</p>
      </header>

      <div className={cardCls}>
        <SetupScreen onStart={startSession} />
      </div>

      <section className={`${cardCls} flex flex-col gap-4`}>
        <h2 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Mikrofonlar</h2>

        {/* How host and guest arrive */}
        <fieldset className="flex flex-wrap items-center gap-4 text-sm">
          <legend className="sr-only">Ses girişi</legend>
          <span>Ses girişi:</span>
          {(
            [
              ['two-mics', 'İki mikrofon'],
              ['one-device', 'Tek cihaz, iki kanal'],
            ] as const
          ).map(([mode, label]) => (
            <label key={mode} className="flex items-center gap-1">
              <input type="radio" name="input-mode" checked={input.inputMode === mode} onChange={() => input.setInputMode(mode)} />
              {label}
            </label>
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={input.detectMicrophones} className={smallBtnCls}>Mikrofonları bul</button>
          <button type="button" onClick={input.enumerateDevices} className={smallBtnCls}>Yenile</button>
          <span className="text-zinc-500 dark:text-zinc-400">Bulunan mikrofon: {microphones.length}</span>
        </div>

        {input.inputMode === 'two-mics' ? (
          <div className="flex flex-wrap gap-4">
            {renderMicSelect('host')}
            {renderMicSelect('guest')}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {renderMicSelect('device')}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{input.swapped ? 'Sunucu: sağ kanal, konuk: sol kanal' : 'Sunucu: sol kanal, konuk: sağ kanal'}</span>
              <button type="button" onClick={input.swapChannels} className={smallBtnCls}>Kanalları değiştir</button>
            </div>
          </div>
        )}
        {input.sameMic && (
          <div className="text-sm text-amber-600 dark:text-amber-400">Sunucu ve konuk için farklı mikrofon seçin.</div>
        )}

        <button
          type="button"
          onClick={() => (tracking ? input.stopTracking() : input.startTracking())}
          className={`self-center rounded-md px-6 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
            tracking ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'
          }`}
          disabled={tracking ? false : !canStart || isBusy}
        >
          {tracking ? 'Dinlemeyi durdur' : 'Dinlemeyi başlat'}
        </button>

        <SpeakerBoxes listening={listening} />
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          Kutu boyanınca mikrofon ses duyuyor. Kalın çerçeve: konuşma onaylandı, kronometre buna göre çalışır.
        </p>

        <div className="flex flex-col items-center gap-1 text-sm">
          <button type="button" onClick={input.measureNoise} disabled={!input.canMeasureNoise} className={smallBtnCls}>
            Ortam gürültüsünü ölç
          </button>
          {input.noise.state === 'measuring' && <span>Ölçülüyor, sessiz olun…</span>}
          {input.noise.state === 'done' && <span>Kaydedildi. Gürültü eşiği: %{((input.noise.floor ?? 0) * 100).toFixed(1)}</span>}
          {input.noise.state === 'error' && <span className="text-red-500">Ölçüm kaydedilemedi.</span>}
          {!tracking && <span className="text-xs text-zinc-500">Ölçüm için dinlemeyi başlatın.</span>}
        </div>
      </section>

      <details className={cardCls}>
        <summary className="cursor-pointer font-medium">Test araçları</summary>
        <div className="mt-4 flex flex-col items-center gap-4">
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => startTest('host')} disabled={testMode === 'host'} className={smallBtnCls}>
              Sunucu konuşsun (5 sn)
            </button>
            <button type="button" onClick={() => startTest('guest')} disabled={testMode === 'guest'} className={smallBtnCls}>
              Konuk konuşsun (5 sn)
            </button>
            <button type="button" onClick={stopTest} disabled={testMode === 'none'} className={smallBtnCls}>
              Testi durdur
            </button>
          </div>
          <FileTestControls {...fileTest} />
        </div>
      </details>
    </main>
  );
}
