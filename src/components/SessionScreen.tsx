'use client';

import React from 'react';
import FileTestControls, { type FileTestProps } from '@/components/FileTestControls';
import SpeakerBoxes from '@/components/SpeakerBoxes';
import type { Role } from '@/audio/use-audio-input';
import type { Question } from '@/session/types';
import { QuestionStopwatch } from '@/session/question-stopwatch';
import { useSessionStore } from '@/session/store';
import { formatTime, timerColor, type TimerColor } from '@/session/timer';
import type { RecordingStatus } from '@/recording/podcast-recorder';

export type TestSpeaker = 'host' | 'guest' | 'silence';

interface SessionScreenProps {
  title: string;
  questions: Question[];
  /** Whether any input is currently listening for this person */
  listening: Record<Role, boolean>;
  /** Test mode controls. Only passed when the real microphones are not running. */
  test?: { active: TestSpeaker | null; onSelect: (speaker: TestSpeaker) => void; file: FileTestProps };
  /** State of the session recording, shown in the top left corner */
  recording?: RecordingStatus;
  /**
   * Called on every question change and when the closing screen opens or closes,
   * with the guest time of every question in milliseconds.
   */
  onProgress?: (guestMs: number[], finished: boolean) => void;
}

/** The start button is where the controls appear, so a double click on it must not press one of them */
const IGNORE_CLICKS_MS = 500;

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
export default function SessionScreen({ title, questions, listening, test, recording, onProgress }: SessionScreenProps) {
  // 0 .. questions.length - 1 is a question, questions.length is the closing screen
  const position = useSessionStore((s) => s.position);
  const paused = useSessionStore((s) => s.paused);
  const waitingForHost = useSessionStore((s) => s.waitingForHost);
  const guestSpeaking = useSessionStore((s) => s.speaker === 'guest' && !s.waitingForHost);
  const guestStartMs = useSessionStore((s) => s.guestStartMs);
  const guestEndMs = useSessionStore((s) => s.guestEndMs);
  const countFromMs = useSessionStore((s) => s.countFromMs);
  const detectionWindowMs = useSessionStore((s) => s.detectionWindowMs);
  const yellowRemainingSeconds = useSessionStore((s) => s.settings.yellowRemainingSeconds);
  const goNext = useSessionStore((s) => s.goNext);
  const goPrevious = useSessionStore((s) => s.goPrevious);
  const togglePause = useSessionStore((s) => s.togglePause);
  const [stopwatch] = React.useState(() => new QuestionStopwatch());
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [openedAt] = React.useState(() => performance.now());

  const finished = position >= questions.length;
  const questionIndex = Math.min(position, questions.length - 1);
  const question = questions[questionIndex];
  const isLast = questionIndex === questions.length - 1;
  const blocked = finished || paused;

  // Tell the stopwatch whenever the question, the speaker or the pause changes
  React.useEffect(() => {
    const now = performance.now();
    stopwatch.update(questionIndex, countFromMs, guestSpeaking, blocked, guestStartMs, guestEndMs, now);
  }, [stopwatch, questionIndex, countFromMs, guestSpeaking, blocked, guestStartMs, guestEndMs]);

  // Report the times when the position changes. Runs after the effect above, so the
  // question that was just left has already been stopped and saved in the stopwatch.
  const onProgressRef = React.useRef(onProgress);
  React.useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);
  React.useEffect(() => {
    const now = performance.now();
    onProgressRef.current?.(questions.map((_, i) => stopwatch.elapsedMs(now, i)), finished);
  }, [stopwatch, questions, position, finished]);

  // Refresh the shown time, rounded to 0.1 s so the screen does not redraw every frame.
  // It is shown as late as detection answers (half its window), so it never has to go back.
  React.useEffect(() => {
    let frame = 0;
    const tick = () => {
      setElapsedMs(Math.floor(stopwatch.shownMs(performance.now(), detectionWindowMs / 2) / 100) * 100);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stopwatch, detectionWindowMs]);

  const resetQuestion = React.useCallback(() => stopwatch.resetCurrent(performance.now()), [stopwatch]);

  // Keyboard shortcuts: Space next, Z previous, P pause, R reset the current question's time
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return; // typing in the settings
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
  const color = timerColor(elapsedMs, durationMs, yellowRemainingSeconds);
  const overtimeMs = elapsedMs - durationMs;

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-white">
      {recording && <RecordingBadge status={recording} />}
      {/* Sliding area: the question panel, then the closing panel */}
      <div className="relative flex-1 overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 flex w-[200%] transition-transform duration-700 ease-in-out"
          style={{ transform: finished ? 'translateX(-50%)' : 'translateX(0)' }}
        >
          <section className="flex w-1/2 flex-col gap-4 px-8 py-5" aria-hidden={finished}>
            <div className="text-xl text-zinc-400">{title}</div>

            <div className="flex flex-[3] flex-col overflow-y-auto rounded-2xl border-2 border-zinc-700 bg-zinc-900 px-8 py-4">
              <div className="text-3xl font-semibold text-zinc-400">
                Soru {questionIndex + 1} / {questions.length}
              </div>
              <p className="mt-3 text-[clamp(1.75rem,3.5vw,3.5rem)] font-semibold leading-tight">
                {question.text}
              </p>
            </div>

            <SpeakerBoxes listening={listening} compact />

            <div
              className={`flex flex-[2] items-center justify-between gap-8 rounded-2xl px-10 py-4 transition-colors duration-500 ${TIMER_BOX_CLS[color]}`}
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
                {(paused || waitingForHost) && (
                  <div className="rounded-lg bg-black/30 px-4 py-1 text-2xl font-semibold text-white">
                    {paused ? 'Duraklatıldı' : 'Sunucu bekleniyor'}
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
      <footer
        onClickCapture={(e) => {
          if (performance.now() - openedAt < IGNORE_CLICKS_MS) e.stopPropagation();
        }}
        className="flex flex-col items-center gap-2 border-t border-zinc-800 px-8 py-3"
      >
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
        {test && (
          <div className="text-zinc-500">
            <FileTestControls {...test.file} />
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

const RECORDING_TEXT: Record<RecordingStatus['state'], string> = {
  idle: '',
  starting: 'Kayıt başlatılıyor…',
  recording: 'Kayıt',
  paused: 'Kayıt duraklatıldı',
  error: 'Kayıt hatası',
};

/** Small recording indicator in the top left corner. */
function RecordingBadge({ status }: { status: RecordingStatus }) {
  if (status.state === 'idle') return null;
  const dot =
    status.state === 'recording' ? 'bg-red-500 animate-pulse' : status.state === 'error' ? 'bg-amber-400' : 'bg-zinc-500';
  return (
    <div className="fixed left-4 top-4 z-10 flex items-center gap-2 text-sm text-zinc-400" role="status">
      <span className={`h-3 w-3 rounded-full ${dot}`} aria-hidden="true" />
      <span className={status.state === 'error' ? 'text-amber-400' : undefined}>
        {status.error ?? RECORDING_TEXT[status.state]}
      </span>
    </div>
  );
}
