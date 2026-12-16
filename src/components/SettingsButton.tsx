'use client';

import React from 'react';
import { useSessionStore } from '@/session/store';
import { saveSettings } from '@/settings/save-settings';

/**
 * Gear icon in the top right corner. Opens the color setting.
 * The session screen ignores its keyboard shortcuts while a dialog is open.
 */
export default function SettingsButton() {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const [value, setValue] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  const open = () => {
    setValue(String(useSessionStore.getState().settings.yellowRemainingSeconds));
    setError(null);
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      useSessionStore.getState().setSettings(await saveSettings({ yellowRemainingSeconds: Number(value) }));
      close();
    } catch (err) {
      console.error('Could not save settings', err);
      setError('Ayar kaydedilemedi.');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          open();
        }}
        aria-label="Ayarlar"
        title="Ayarlar"
        className="fixed right-4 top-4 z-10 rounded-full p-2 text-zinc-500 hover:bg-zinc-500/20 hover:text-zinc-300"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto rounded-xl border border-zinc-600 bg-zinc-900 p-6 text-white backdrop:bg-black/60"
      >
        <form onSubmit={save} className="flex w-80 flex-col gap-4">
          <h2 className="text-xl font-semibold">Ayarlar</h2>
          <label className="flex flex-col gap-1 text-sm">
            Sarı renk: kalan süre (saniye)
            <input
              type="number"
              min={0}
              step={1}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="rounded border border-zinc-600 bg-zinc-800 px-3 py-2 text-base"
            />
          </label>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} className="rounded-md border border-zinc-600 px-4 py-2 text-sm">
              Vazgeç
            </button>
            <button type="submit" className="rounded-md border border-green-500 px-4 py-2 text-sm text-green-400">
              Kaydet
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
