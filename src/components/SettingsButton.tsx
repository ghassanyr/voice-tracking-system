'use client';

import React from 'react';
import type { Role } from '@/audio/use-audio-input';
import LiveLevels from '@/components/LiveLevels';
import { useSessionStore } from '@/session/store';
import { saveSettings } from '@/settings/save-settings';
import { SETTING_FIELDS, SETTING_SECTIONS, isValidSettingValue, type SettingField } from '@/settings/setting-fields';
import type { AppSettings } from '@/settings/settings';

interface SettingsButtonProps {
  /** Whether any input is currently listening for this person */
  listening: Record<Role, boolean>;
  inSession?: boolean;
}

/**
 * Gear icon in the top right corner. Opens the settings page, built from SETTING_FIELDS.
 * The session screen ignores its keyboard shortcuts while a dialog is open.
 */
export default function SettingsButton({ listening, inSession = false }: SettingsButtonProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  /** What is typed in each field, by setting key */
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);

  const open = () => {
    const settings = useSessionStore.getState().settings;
    setValues(Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, String(settings[f.key])])));
    setError(null);
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const change: Record<string, unknown> = {};
    for (const field of SETTING_FIELDS) {
      const typed = (values[field.key] ?? '').trim();
      const value = field.kind === 'number' ? Number(typed) : typed;
      if (typed === '' || !isValidSettingValue(field.key, value)) {
        setError(`Geçersiz değer: ${field.label}`);
        return;
      }
      change[field.key] = value;
    }
    try {
      useSessionStore.getState().setSettings(await saveSettings(change as Partial<AppSettings>));
      close();
    } catch (err) {
      console.error('Could not save settings', err);
      setError('Ayarlar kaydedilemedi.');
    }
  };

  const renderField = (field: SettingField) => {
    const value = values[field.key] ?? '';
    const onChange = (v: string) => setValues((prev) => ({ ...prev, [field.key]: v }));
    const locked = inSession && !!field.setupOnly;
    const inputCls = 'rounded border border-zinc-600 bg-zinc-800 px-3 py-2 text-base disabled:opacity-50';
    return (
      <label key={field.key} className="flex flex-col gap-1 text-sm">
        {field.label}
        {field.kind === 'number' ? (
          <input
            type="number"
            min={field.min}
            max={field.max}
            step={field.step}
            required
            disabled={locked}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={inputCls}
          />
        ) : (
          <select
            value={value}
            disabled={locked}
            onChange={(e) => onChange(e.target.value)}
            className={`${inputCls} [color-scheme:dark]`}
          >
            {field.options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {(locked || field.help) && (
          <span className="text-xs text-zinc-400">{locked ? 'Oturum sırasında değiştirilemez.' : field.help}</span>
        )}
      </label>
    );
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
        className="m-auto max-h-[90vh] overflow-y-auto rounded-xl border border-zinc-600 bg-zinc-900 p-6 text-white backdrop:bg-black/60"
      >
        {/* noValidate: the browser would reject a measured noise floor that is finer than the step */}
        <form onSubmit={save} noValidate className="flex w-96 flex-col gap-5">
          <h2 className="text-xl font-semibold">Ayarlar</h2>
          {SETTING_SECTIONS.map((section) => (
            <fieldset key={section} className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-400">{section}</legend>
              {section === 'Mikrofon ve ortam gürültüsü' && <LiveLevels listening={listening} />}
              {SETTING_FIELDS.filter((f) => f.section === section).map(renderField)}
            </fieldset>
          ))}
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="sticky bottom-0 flex justify-end gap-2 bg-zinc-900 pt-2">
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
