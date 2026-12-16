'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useAudioInput, type Slot, type TestMode } from '@/audio/use-audio-input';
import type { Question } from '@/session/types';
import { useSessionStore } from '@/session/store';
import SessionScreen, { type TestSpeaker } from '@/components/SessionScreen';
import FileTestControls from '@/components/FileTestControls';
import SettingsButton from '@/components/SettingsButton';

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
  'rounded border border-zinc-300 px-2 py-1 text-xs text-blue-500 hover:bg-zinc-100 hover:text-blue-600 ' +
  'dark:border-zinc-600 dark:text-blue-400 dark:hover:bg-zinc-700 dark:hover:text-blue-300';

export default function Home() {
  const input = useAudioInput();
  const speakerState = useSessionStore((s) => s.speaker);
  const hostLevel = useSessionStore((s) => s.hostLevel);
  const guestLevel = useSessionStore((s) => s.guestLevel);

  // Session: setup screen first, then the session screen
  const [view, setView] = React.useState<'setup' | 'session'>('setup');
  const [podcast, setPodcast] = React.useState<{ title: string; questions: Question[] } | null>(null);

  const { tracking, testMode, startTest, stopTest, canStart, isBusy, microphones } = input;
  const fileTest = { file: input.file, onPick: input.pickFile, onRestart: input.playFile, onStop: input.stopFile };

  // ---------- UI helpers ----------
  const renderMicSelect = (slot: Slot) => {
    const label = slot === 'host' ? 'Host mic:' : slot === 'guest' ? 'Guest mic:' : 'Cihaz:';
    const value = input.selected[slot]?.deviceId || '';
    const otherId = slot === 'device' ? undefined : input.selected[slot === 'host' ? 'guest' : 'host']?.deviceId;
    const st = input.status[slot];

    return (
      <div className="flex flex-col items-start gap-1">
        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          {label}
          <select
            value={value}
            onChange={(e) => input.selectMic(slot, e.target.value)}
            className={selectCls}
          >
            <option value="" className={optionCls}>Select a microphone</option>
            {microphones.map((mic) => (
              <option
                key={mic.deviceId}
                value={mic.deviceId}
                disabled={mic.deviceId === otherId}
                className={optionCls}
              >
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
                : 'text-zinc-600 dark:text-zinc-400'
            }
          >
            {st.state === 'idle' ? 'Idle' : st.state === 'starting' ? 'Starting…' : st.state === 'active' ? 'Active' : 'Error'}
          </span>
          {st.error && <span className="ml-2 text-red-500">{st.error}</span>}
        </div>
      </div>
    );
  };

  // ---------- Session ----------
  const startSession = (title: string, questions: Question[]) => {
    useSessionStore.getState().startSession();
    setPodcast({ title, questions });
    setView('session');
  };

  if (view === 'session' && podcast) {
    const activeTest =
      (Object.keys(SESSION_TEST_MODES) as TestSpeaker[]).find((s) => SESSION_TEST_MODES[s] === testMode) ?? null;
    return (
      <>
        <SettingsButton />
        <SessionScreen
          title={podcast.title}
          questions={podcast.questions}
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
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <SettingsButton />
      <h1 className="text-4xl font-semibold tracking-tight dark:text-zinc-100">Voice Tracking System</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Speaker detection active - separate microphone per speaker
      </p>

      <SetupScreen onStart={startSession} />
      <hr className="my-4 w-full max-w-3xl border-zinc-200 dark:border-zinc-700" />

      {/* Microphone list controls */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm text-zinc-700 dark:text-zinc-300">Available microphones: {microphones.length}</span>
        <button onClick={input.enumerateDevices} className={smallBtnCls}>Refresh</button>
        <button onClick={input.detectMicrophones} className={smallBtnCls}>Detect Mics</button>
      </div>

      {/* How host and guest arrive */}
      <fieldset className="flex items-center gap-4 text-sm text-zinc-700 dark:text-zinc-300">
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

      {input.inputMode === 'two-mics' ? (
        <div className="flex flex-wrap justify-center gap-6 mb-2">
          {renderMicSelect('host')}
          {renderMicSelect('guest')}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 mb-2">
          {renderMicSelect('device')}
          <div className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <span>{input.swapped ? 'Sunucu: sağ kanal, konuk: sol kanal' : 'Sunucu: sol kanal, konuk: sağ kanal'}</span>
            <button type="button" onClick={input.swapChannels} className={smallBtnCls}>Kanalları değiştir</button>
          </div>
        </div>
      )}
      {input.sameMic && (
        <div className="text-sm text-amber-600 dark:text-amber-400">
          Host and Guest must use different microphones.
        </div>
      )}

      {/* Start / Stop */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => (tracking ? input.stopTracking() : input.startTracking())}
          className={
            tracking
              ? 'rounded-md border border-red-500 px-4 py-2 text-sm text-red-600 dark:text-red-400 disabled:opacity-50'
              : 'rounded-md border border-green-500 px-4 py-2 text-sm text-green-600 dark:text-green-400 disabled:opacity-50'
          }
          disabled={tracking ? false : !canStart || isBusy}
        >
          {tracking ? 'Stop Tracking' : 'Start Tracking'}
        </button>
      </div>

      {/* Levels */}
      <div className="flex flex-col items-center gap-4 w-full max-w-md">
        <div className="flex gap-6">
          <div className="min-w-32">
            <div className="text-sm text-green-600 dark:text-green-400">Host</div>
            <div className="h-8 w-full bg-gray-200 dark:bg-zinc-700 rounded-lg overflow-hidden">
              <div
                className="h-full bg-green-500 rounded-lg transition-all duration-200 ease-out"
                style={{ width: `${Math.min(100, hostLevel * 100)}%` }}
                aria-label="Host level"
              ></div>
            </div>
            <div className="text-xs text-green-500">{(hostLevel * 100).toFixed(0)}%</div>
          </div>

          <div className="min-w-32">
            <div className="text-sm text-blue-600 dark:text-blue-400">Guest</div>
            <div className="h-8 w-full bg-gray-200 dark:bg-zinc-700 rounded-lg overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-lg transition-all duration-200 ease-out"
                style={{ width: `${Math.min(100, guestLevel * 100)}%` }}
                aria-label="Guest level"
              ></div>
            </div>
            <div className="text-xs text-blue-500">{(guestLevel * 100).toFixed(0)}%</div>
          </div>
        </div>

        <div className="text-sm text-zinc-700 dark:text-zinc-300">
          Current speaker: <span className="font-medium">{speakerState}</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-sm text-zinc-700 dark:text-zinc-300">
          <button
            type="button"
            onClick={input.measureNoise}
            disabled={!input.canMeasureNoise}
            className={`${smallBtnCls} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Ortam gürültüsünü ölç
          </button>
          {input.noise.state === 'measuring' && <span>Ölçülüyor, sessiz olun…</span>}
          {input.noise.state === 'done' && <span>Kaydedildi. Gürültü eşiği: %{((input.noise.floor ?? 0) * 100).toFixed(1)}</span>}
          {input.noise.state === 'error' && <span className="text-red-500">Ölçüm kaydedilemedi.</span>}
          {!tracking && <span className="text-xs text-zinc-500">Ölçüm için mikrofonları başlatın.</span>}
        </div>
      </div>

      {/* Test mode */}
      <div className="flex gap-2 my-4">
        <button
          onClick={() => startTest('host')}
          className="rounded-md border border-green-500 px-4 py-2 text-sm text-green-600 dark:text-green-400 disabled:opacity-50"
          disabled={testMode === 'host'}
        >
          Test Mode: Host
        </button>
        <button
          onClick={() => startTest('guest')}
          className="rounded-md border border-blue-500 px-4 py-2 text-sm text-blue-600 dark:text-blue-400 disabled:opacity-50"
          disabled={testMode === 'guest'}
        >
          Test Mode: Guest
        </button>
        <button
          onClick={stopTest}
          className="rounded-md border border-gray-500 px-4 py-2 text-sm text-gray-600 dark:text-zinc-300 disabled:opacity-50"
          disabled={testMode === 'none'}
        >
          Stop Test
        </button>
      </div>
      <div className="text-zinc-600 dark:text-zinc-400">
        <FileTestControls {...fileTest} />
      </div>
    </main>
  );
}