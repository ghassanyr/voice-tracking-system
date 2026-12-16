'use client';

import type { Role } from '@/audio/use-audio-input';
import { useSessionStore } from '@/session/store';

interface SpeakerBoxesProps {
  /** Whether any input is currently listening for this person */
  listening: Record<Role, boolean>;
  /** Small version for the session screen, which is always dark. The large one is for the setup page. */
  compact?: boolean;
}

// Sky and violet, so the boxes are not mistaken for the green, yellow and red timer
const PEOPLE: { role: Role; name: string; litCls: string }[] = [
  { role: 'host', name: 'Sunucu', litCls: 'bg-sky-600 text-white' },
  { role: 'guest', name: 'Konuk', litCls: 'bg-violet-600 text-white' },
];

/**
 * One box per person.
 * - Filled ("Ses var"): their mic hears a voice right now.
 * - Thick border ("Konuşuyor"): confirmed after the start delay. This is what drives the stopwatch.
 */
export default function SpeakerBoxes({ listening, compact }: SpeakerBoxesProps) {
  return (
    <div className="flex w-full gap-4">
      {PEOPLE.map((p) => (
        <Box key={p.role} {...p} on={listening[p.role]} compact={compact} />
      ))}
    </div>
  );
}

function Box({ role, name, litCls, on, compact }: (typeof PEOPLE)[number] & { on: boolean; compact?: boolean }) {
  const heard = useSessionStore((s) => s.audible === role || s.audible === 'both');
  const confirmed = useSessionStore((s) => s.speaker === role);
  const level = useSessionStore((s) => (role === 'host' ? s.hostLevel : s.guestLevel));
  const lit = on && heard;
  const speaking = on && confirmed;

  const idleCls = compact
    ? 'bg-zinc-900 text-zinc-500'
    : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400';
  const borderCls = !on
    ? 'border-dashed border-zinc-500/50'
    : speaking
    ? compact
      ? 'border-white'
      : 'border-zinc-900 dark:border-white'
    : 'border-transparent';

  return (
    <div
      data-role={role}
      data-lit={lit}
      data-speaking={speaking}
      // Lights up at once and fades late, so the gaps between words do not flicker
      className={`flex flex-1 rounded-2xl border-4 transition-colors ${lit ? `${litCls} duration-75` : `${idleCls} delay-300 duration-200`} ${borderCls} ${
        compact ? 'items-center justify-between px-6 py-2' : 'flex-col items-center gap-2 p-5'
      }`}
    >
      <div className={compact ? 'text-2xl font-semibold' : 'text-3xl font-semibold'}>{name}</div>
      <div className={compact ? 'text-xl font-medium' : 'text-lg font-medium'}>
        {!on ? (
          'Kapalı'
        ) : speaking ? (
          'Konuşuyor'
        ) : (
          <span aria-hidden={!lit} className={`transition-opacity ${lit ? 'opacity-100' : 'opacity-0 delay-300'}`}>
            Ses var
          </span>
        )}
      </div>
      {!compact && (
        <>
          <div className="h-3 w-full overflow-hidden rounded-full bg-black/20">
            <div
              className="h-full rounded-full bg-current transition-[width] duration-200 ease-out"
              style={{ width: `${Math.min(100, level * 100)}%` }}
            />
          </div>
          <div className="text-xs tabular-nums">Seviye %{(level * 100).toFixed(0)}</div>
        </>
      )}
    </div>
  );
}
