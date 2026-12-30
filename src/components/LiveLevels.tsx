'use client';

import type { Role } from '@/audio/use-audio-input';
import { useSessionStore } from '@/session/store';

const PEOPLE: { role: Role; name: string }[] = [
  { role: 'host', name: 'Sunucu' },
  { role: 'guest', name: 'Konuk' },
];

/**
 * How loud each person is right now, for the settings page.
 * Its own component, so the levels redraw only these bars and not the whole form.
 */
export default function LiveLevels({ listening }: { listening: Record<Role, boolean> }) {
  const levels = { host: useSessionStore((s) => s.hostLevel), guest: useSessionStore((s) => s.guestLevel) };
  return (
    <div className="flex flex-col gap-1 text-sm">
      {PEOPLE.map(({ role, name }) => {
        const level = listening[role] ? levels[role] : 0;
        return (
          <div key={role} className="flex items-center gap-3">
            <span className="w-14">{name}</span>
            <progress value={level} max={1} aria-label={`${name} ses seviyesi`} className="h-2 min-w-0 flex-1" />
            <span className="w-14 text-right tabular-nums">
              {listening[role] ? `%${(level * 100).toFixed(0)}` : 'Kapalı'}
            </span>
          </div>
        );
      })}
      <span className="text-xs text-zinc-400">
        Dinleme açıkken ses seviyesini gösterir. İki ses tek kanaldan geliyorsa ikisi aynıdır.
      </span>
    </div>
  );
}
