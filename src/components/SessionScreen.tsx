'use client';

import React from 'react';
import type { AppSettings } from '@/settings/settings';
import type { Question } from '@/session/types';
import { QuestionStopwatch } from '@/session/question-stopwatch';
import { formatTime, timerColor, type TimerColor } from '@/session/timer';

export type TestSpeaker = 'host' | 'guest' | 'silence';

interface SessionScreenProps {
  title: string;
  questions: Question[];
  settings: AppSettings;
  /** True while detection says the guest is speaking */
  guestSpeaking: boolean;
  /** When the guest really started speaking (performance.now() ms), as reported by detection */
  guestStartRef: React.RefObject<number | null>;
  /** Test mode controls. Only passed when the real microphones are not running. */
  test?: { active: TestSpeaker | null; onSelect: (speaker: TestSpeaker) => void };
}

const TIMER_BOX_CLS: Record<TimerColor, string> = {
  green: 'bg-green-600 text-white',
  yellow: 'bg-yellow-400 text-black',
  red: 'bg-red-600 text-white',
};

const TEST_BUTTONS: { speaker: TestSpeaker; label: string }[] = [
  { speaker: 'host', label: 'Sunucu konuşuyor' },
  { speaker: 'guest', label: 'Konuk konuşuyor' },
  { speaker: 'silence', label: 'Sessizlik' },
];

/** The shared screen the host and guest watch during the session. */
export default function SessionScreen({
  title,
  questions,
  settings,
  guestSpeaking,
  guestStartRef,
  test,
}: SessionScreenProps) {
  // 0 .. questions.length - 1 is a question, questions.length is the closing screen
  const [position, setPosition] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const [stopwatch] = React.useState(() => new QuestionStopwatch());
  const [elapsedMs, setElapsedMs] = React.useState(0);

  const finished = position >= questions.length;
  const questionIndex = Math.min(position, questions.length - 1);
  const question = questions[questionIndex];
  const isLast = questionIndex === questions.length - 1;
  const running = !finished && !paused && guestSpeaking;

  // Tell the stopwatch whenever the question or the running state changes
  React.useEffect(() => {
    stopwatch.update(questionIndex, running, guestStartRef.current, performance.now());
  }, [stopwatch, questionIndex, running, guestStartRef]);

  // Refresh the shown time, rounded to 0.1 s so the screen does not redraw every frame
  React.useEffect(() => {
    let frame = 0;
    const tick = () => {
      setElapsedMs(Math.floor(stopwatch.elapsedMs(performance.now()) / 100) * 100);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stopwatch]);

  const goNext = React.useCallback(
    () => setPosition((p) => Math.min(p + 1, questions.length)),
    [questions.length]
  );
  const goPrevious = React.useCallback(() => setPosition((p) => Math.max(p - 1, 0)), []);
  const togglePause = React.useCallback(() => setPaused((p) => !p), []);
  const resetQuestion = React.useCallback(() => stopwatch.resetCurrent(performance.now()), [stopwatch]);

  // Keyboard shortcuts: Space next, Z previous, P pause, R reset the current question's time
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.key === ' ') {
        e.preventDefault(); // no page scroll and no click on a focused button
        goNext();
      } else if (key === 'z') {
        e.preventDefault();
        goPrevious();
      } else if (key === 'p' && !finished) {
        e.preventDefault();
        togglePause();
      } else if (key === 'r' && !finished) {
        e.preventDefault();
        resetQuestion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrevious, togglePause, resetQuestion, finished]);

  const durationMs = question.suggestedAnswerDuration * 60_000;
  const color = timerColor(elapsedMs, durationMs, settings.greenFraction, settings.redLastSeconds);
  const overtimeMs = elapsedMs - durationMs;

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-white">
      {/* Sliding area: the question panel, then the closing panel */}
      <div className="relative flex-1 overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 flex w-[200%] transition-transform duration-700 ease-in-out"
          style={{ transform: finished ? 'translateX(-50%)' : 'translateX(0)' }}
        >
          <section className="flex w-1/2 flex-col gap-6 p-8" aria-hidden={finished}>
            <div className="text-xl text-zinc-400">{title}</div>

            <div className="flex flex-[3] flex-col overflow-y-auto rounded-2xl border-2 border-zinc-700 bg-zinc-900 p-8">
              <div className="text-3xl font-semibold text-zinc-400">
                Soru {questionIndex + 1} / {questions.length}
              </div>
              <p className="mt-6 text-[clamp(1.75rem,3.5vw,3.5rem)] font-semibold leading-tight">
                {question.text}
              </p>
            </div>

            <div
              className={`flex flex-[2] items-center justify-between gap-8 rounded-2xl px-10 py-6 transition-colors duration-500 ${TIMER_BOX_CLS[color]}`}
            >
              <div className="font-mono text-[clamp(4rem,13vw,11rem)] font-bold leading-none tabular-nums">
                {formatTime(elapsedMs)}
              </div>
              <div className="flex flex-col items-end gap-2 text-right">
                <div className="text-2xl font-medium">Hedef</div>
                <div className="font-mono text-5xl font-bold tabular-nums">{formatTime(durationMs)}</div>
                {overtimeMs > 0 && (
                  <>
                    <div className="font-mono text-5xl font-bold tabular-nums">+{formatTime(overtimeMs)}</div>
                    <div className="text-2xl font-semibold">Süre doldu</div>
                  </>
                )}
                {paused && (
                  <div className="rounded-lg bg-black/30 px-4 py-1 text-2xl font-semibold text-white">
                    Duraklatıldı
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="flex w-1/2 items-center justify-center p-8" aria-hidden={!finished}>
            <p className="max-w-5xl text-center text-[clamp(2rem,5vw,4.5rem)] font-semibold leading-tight">
              Sorularımız bu kadardı, cevaplarınız için teşekkürler
            </p>
          </section>
        </div>
      </div>

      {/* Controls stay in place, also on the closing screen */}
      <footer className="flex flex-col items-center gap-4 border-t border-zinc-800 px-8 py-5">
        <div className="flex gap-4">
          <ShortcutButton label="Sıfırla" shortcut="R" ariaShortcut="R" onClick={resetQuestion} disabled={finished} />
          <ShortcutButton label="Önceki" shortcut="Z" ariaShortcut="Z" onClick={goPrevious} disabled={position === 0} />
          <ShortcutButton
            label={paused ? 'Devam et' : 'Duraklat'}
            shortcut="P"
            ariaShortcut="P"
            onClick={togglePause}
            disabled={finished}
          />
          <ShortcutButton
            label={isLast ? 'Bitir' : 'Sonraki'}
            shortcut="Boşluk"
            ariaShortcut="Space"
            onClick={goNext}
            disabled={finished}
          />
        </div>

        {test && (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <span>Test modu:</span>
            {TEST_BUTTONS.map(({ speaker, label }) => (
              <button
                key={speaker}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  test.onSelect(speaker);
                }}
                className={
                  test.active === speaker
                    ? 'rounded border border-zinc-300 px-3 py-1 text-zinc-100'
                    : 'rounded border border-zinc-700 px-3 py-1 hover:text-zinc-300'
                }
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
}

interface ShortcutButtonProps {
  label: string;
  /** Shown in the hover tooltip */
  shortcut: string;
  /** Key name for screen readers, e.g. "Space" */
  ariaShortcut: string;
  onClick: () => void;
  disabled?: boolean;
}

/** Large button that shows its keyboard shortcut on hover. */
function ShortcutButton({ label, shortcut, ariaShortcut, onClick, disabled }: ShortcutButtonProps) {
  return (
    <div className="group relative">
      <button
        type="button"
        aria-keyshortcuts={ariaShortcut}
        disabled={disabled}
        onClick={(e) => {
          e.currentTarget.blur(); // so a later Space press never also clicks this button
          onClick();
        }}
        className="min-w-44 rounded-xl border-2 border-zinc-600 bg-zinc-800 px-8 py-4 text-2xl font-semibold hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-zinc-800"
      >
        {label}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-white px-3 py-1 text-base font-medium text-black opacity-0 transition-opacity group-hover:opacity-100"
      >
        Kısayol: {shortcut}
      </span>
    </div>
  );
}
