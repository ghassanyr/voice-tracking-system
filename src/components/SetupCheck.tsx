'use client';

import React from 'react';
import { STRATEGY_FOR_LAYOUT, type SetupResult } from '@/audio/setup-check';
import type { SetupCheck as Check } from '@/audio/use-setup-check';
import { useSessionStore } from '@/session/store';

interface SetupCheckProps {
  check: Check;
  /** The test file used instead of the microphone, if any */
  fileName: string | null;
  /** A device or a test file is chosen and free to use */
  canStart: boolean;
  /** Starts the check with the host's turn */
  onStart: () => void;
  onGuest: () => void;
  onCancel: () => void;
  /** null: back to the microphone */
  onPickFile: (file: File | null) => void;
  /** The method that fits could not be saved */
  saveFailed: boolean;
  /** Opens the voice sample page, the next step for the voice strategy */
  onSamples: () => void;
  /** Back to the setup page */
  onClose: () => void;
  /** The microphone and room noise controls, shown as the first step */
  children: React.ReactNode;
}

const PROMPT: Record<Check['step'], string> = {
  idle: 'Önce sunucu konuşacak, sonra konuk.',
  starting: 'Başlatılıyor…',
  host: 'Sunucu konuşsun, konuk sussun.',
  'host-done': 'Sunucu tamam. Sunucu sussun, sustuktan sonra "Konuğu dinle"ye basın.',
  guest: 'Konuk konuşsun, sunucu sussun.',
};

export const STRATEGY_LABEL = { channel: 'Kanal tabanlı', voice: 'Ses tabanlı' };

/** What the check found, in words */
export function describeSetup(result: SetupResult): string {
  switch (result.layout) {
    case 'separate':
      return result.swapped
        ? 'Sesler ayrı kanallarda: sunucu sağda, konuk solda.'
        : 'Sesler ayrı kanallarda: sunucu solda, konuk sağda.';
    case 'same-sound':
      return 'İki kanalda da iki ses var.';
    case 'one-channel':
      return 'Tek kanal var, iki ses karışık geliyor.';
    case 'silent-side':
      return (
        `${result.side === 'left' ? 'Sol' : 'Sağ'} kanalda ses yok, yöntem seçilmedi. İki mikrofon varsa ikisinin de açık ` +
        'olduğunu kontrol edip yeniden deneyin. Tek mikrofon kullanıyorsanız ses girişi olarak "Tek cihaz, tek kanal" seçin.'
      );
    case 'unclear':
      return 'Ses düzeni anlaşılamadı. Sırayla konuşup yeniden deneyin veya yöntemi kendiniz seçin.';
  }
}

const buttonCls =
  'rounded border border-zinc-300 px-3 py-1 text-sm text-blue-600 hover:bg-zinc-100 disabled:cursor-not-allowed ' +
  'disabled:opacity-50 dark:border-zinc-600 dark:text-blue-400 dark:hover:bg-zinc-700';
const mainButtonCls =
  'rounded-md bg-green-600 px-6 py-3 text-lg font-medium text-white hover:bg-green-700 disabled:cursor-not-allowed ' +
  'disabled:opacity-50';
const cardCls = 'flex flex-col gap-4 rounded-2xl border border-zinc-200 p-6 dark:border-zinc-700';
const headingCls = 'text-xl font-semibold text-zinc-900 dark:text-zinc-100';

const formatSeconds = (seconds: number) => seconds.toLocaleString('tr', { minimumFractionDigits: 1 });

/** The page where the host and the guest talk in turn, so the app can say how their voices arrive. */
export default function SetupCheck(props: SetupCheckProps) {
  const { check, fileName, canStart, onStart, onGuest, onCancel, onPickFile, saveFailed, onSamples, onClose, children } = props;
  const { step, seconds, result, error } = check;
  const target = useSessionStore((s) => s.settings.setupCheckSeconds);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const strategy = result && STRATEGY_FOR_LAYOUT[result.layout];
  /** Saved, and not changed by hand since */
  const inUse = useSessionStore((s) => s.settings.strategy) === strategy;
  const samplesNext = inUse && strategy === 'voice';

  // The person who talks sees the bar, and everyone sees the answer
  const talkRef = React.useRef<HTMLElement>(null);
  const running = step !== 'idle';
  React.useEffect(() => {
    if (running || result) talkRef.current?.scrollIntoView();
  }, [running, result]);

  // The button that opens this page is far down the setup page. After the one above, so an old answer does not matter.
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <main className="flex flex-1 flex-col items-center p-8 text-zinc-700 dark:text-zinc-300">
      <div className="flex w-full max-w-3xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold text-zinc-900 dark:text-zinc-100">Kurulum kontrolü</h1>
          <button type="button" onClick={onClose} className={buttonCls}>Kuruluma dön</button>
        </header>

        <section className={cardCls}>
          <h2 className={headingCls}>1. Cihazı hazırlayın</h2>
          <p className="text-sm">
            Cihazı seçin. Ortam sessiz değilse dinlemeyi başlatıp kimse konuşmazken ortam gürültüsünü ölçün.
          </p>
          {children}
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4 text-sm dark:border-zinc-700">
            <span>Mikrofon yerine test dosyası:</span>
            <button type="button" onClick={() => fileInput.current?.click()} className={buttonCls}>Dosya seç</button>
            {fileName && (
              <>
                <span>{fileName}</span>
                <button type="button" onClick={() => onPickFile(null)} className={buttonCls}>Mikrofonu kullan</button>
              </>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = ''; // the same file can be picked again
                if (picked) onPickFile(picked);
              }}
            />
          </div>
        </section>

        <section ref={talkRef} className={cardCls}>
          <h2 className={headingCls}>2. Sırayla konuşun</h2>
          <p aria-live="polite" className="text-center text-2xl font-medium text-zinc-900 dark:text-zinc-100">
            {PROMPT[step]}
          </p>
          {(step === 'host' || step === 'guest') && (
            <div className="flex items-center gap-4">
              <progress value={seconds} max={target} aria-label="Duyulan konuşma" className="h-3 flex-1" />
              <span className="tabular-nums">{formatSeconds(seconds)} / {formatSeconds(target)} sn</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-4">
            {step === 'idle' && (
              <button type="button" onClick={onStart} disabled={!canStart} className={samplesNext ? buttonCls : mainButtonCls}>
                {result ? 'Yeniden kontrol et' : 'Sunucuyu dinle'}
              </button>
            )}
            {step === 'host-done' && (
              <button type="button" onClick={onGuest} className={mainButtonCls}>Konuğu dinle</button>
            )}
            {step !== 'idle' && <button type="button" onClick={onCancel} className={buttonCls}>Vazgeç</button>}
          </div>
          {error && <p className="text-center text-sm text-red-500">{error}</p>}
          <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
            Süre yalnızca konuşma duyulunca ilerler. İlerlemiyorsa mikrofonun açık olduğunu kontrol edin. Ses kaydedilmez.
          </p>
        </section>

        {result && (
          <section aria-live="polite" className={cardCls}>
            <h2 className={headingCls}>Sonuç</h2>
            <p className="text-lg text-zinc-900 dark:text-zinc-100">{describeSetup(result)}</p>
            {fileName && result.layout === 'separate' && result.swapped && (
              <p>Test dosyasında sunucu sol kanalda olmalı. Kanallar değiştirilmedi.</p>
            )}
            {strategy && <p>{inUse ? 'Seçilen yöntem' : 'Uygun yöntem'}: <strong>{STRATEGY_LABEL[strategy]}</strong></p>}
            {strategy && !inUse && saveFailed && (
              <p className="text-sm text-red-500">Yöntem kaydedilemedi. Yeniden kontrol edin veya kurulumda kendiniz seçin.</p>
            )}
            {samplesNext && (
              <>
                <p className="text-sm">Bu yöntem sunucuyu ve konuğu ses örnekleriyle ayırt eder.</p>
                <button type="button" onClick={onSamples} className={`self-center ${mainButtonCls}`}>Ses örneklerini al</button>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
