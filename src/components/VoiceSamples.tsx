'use client';

import React from 'react';
import type { Role } from '@/audio/use-audio-input';
import type { SampleProgress, VoiceSample } from '@/audio/use-voice-samples';
import { useSessionStore } from '@/session/store';

interface VoiceSamplesProps {
  samples: Record<Role, VoiceSample | null>;
  progress: SampleProgress | null;
  error: { role: Role; message: string } | null;
  /** A microphone is chosen and free to use */
  canRecord: boolean;
  onRecord: (role: Role) => void;
  onPickFile: (role: Role, file: File) => void;
  onCancel: () => void;
  /** Back to the setup page */
  onClose: () => void;
  /** The microphone and room noise controls, shown as the first step */
  children: React.ReactNode;
}

const PEOPLE: { role: Role; label: string }[] = [
  { role: 'host', label: 'Sunucu' },
  { role: 'guest', label: 'Konuk' },
];

/**
 * What both people read: together about a minute of speech, with the vowels on their own, a story,
 * questions, numbers and harder sentences. The app only listens to the voice, it does not check the words.
 */
const VOWELS = 'Aaa, eee, ııı, iii, ooo, ööö, uuu, üüü.';
const STORY =
  'Sabah erkenden uyandım, pencereyi açtım ve derin bir nefes aldım. Dışarıda hafif bir rüzgâr esiyor, ' +
  'ağaçların yaprakları usulca sallanıyordu. Mutfağa geçip kendime bir bardak çay koydum. Komşumuz Jale Hanım ' +
  'bahçede çiçeklerini suluyor, küçük köpeği de peşinden koşuyordu. Öğleye doğru gökyüzü karardı, şimşekler çaktı ' +
  've sağanak yağmur başladı. Yine de keyfim yerindeydi; çünkü akşam eski dostlarımla buluşacak, uzun uzun sohbet ' +
  'edecektik.';
const SENTENCES = [
  'Annem bana mor ve mavi yünler verdi.',
  'Yalnız gemi limana ağır ağır geldi.',
  'Şu köşe yaz köşesi, şu köşe kış köşesi.',
  'Sekiz saksıyı sessizce sokağa çıkardık.',
  'Yarın akşam bizimle yemeğe gelecek misin?',
  'İnanmıyorum, sonunda başardık!',
  'Toplantı saat on dörtte, üçüncü kattaki salonda yapılacak.',
  'Sıfır, bir, iki, üç, dört, beş, altı, yedi, sekiz, dokuz.',
  'Fırından yeni çıkmış sıcak ekmeğin kokusu bütün sokağı sardı.',
  'Bir berber bir berbere, gel beraber bir berber dükkânı açalım demiş.',
  'Pazartesi günü otobüsle Eskişehir’e gidip cuma sabahı döneceğiz.',
  'Kartal kalkar dal sarkar, dal sarkar kartal kalkar.',
  'Bu konuyu daha önce hiç böyle düşünmemiştim, siz ne dersiniz?',
];

const buttonCls =
  'rounded border border-zinc-300 px-3 py-1 text-sm text-blue-600 hover:bg-zinc-100 disabled:cursor-not-allowed ' +
  'disabled:opacity-50 dark:border-zinc-600 dark:text-blue-400 dark:hover:bg-zinc-700';
const cardCls = 'flex flex-col gap-4 rounded-2xl border border-zinc-200 p-6 dark:border-zinc-700';
const headingCls = 'text-xl font-semibold text-zinc-900 dark:text-zinc-100';

/** The page where the host and the guest each read a short text, so the app learns their voices. */
export default function VoiceSamples(props: VoiceSamplesProps) {
  const { samples, progress, error, canRecord, onRecord, onPickFile, onCancel, onClose, children } = props;
  const target = useSessionStore((s) => s.settings.voiceSampleSeconds);
  const fileInput = React.useRef<HTMLInputElement>(null);
  /** Whose file is being picked */
  const pickingFor = React.useRef<Role>('host');
  const reader = progress?.from === 'mic' ? PEOPLE.find((p) => p.role === progress.role) : undefined;

  // The button that opens this page is far down the setup page
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Whoever starts reading sees the text at once, and the result when it ends
  const peopleRef = React.useRef<HTMLElement>(null);
  const textRef = React.useRef<HTMLDivElement>(null);
  const reading = !!reader;
  React.useEffect(() => {
    if (!reading) return;
    const people = peopleRef.current;
    textRef.current?.scrollIntoView();
    return () => {
      people?.scrollIntoView();
    };
  }, [reading]);

  const pickFile = (role: Role) => {
    pickingFor.current = role;
    fileInput.current?.click();
  };

  const renderStatus = (role: Role) => {
    if (progress?.role === role) return progress.from === 'file' ? 'Dosya okunuyor…' : 'Metni okuyun';
    if (error?.role === role) return <span className="text-red-500">{error.message}</span>;
    const sample = samples[role];
    if (!sample) return 'Örnek yok';
    return (
      <span className="text-green-600 dark:text-green-400">
        Hazır: {Math.round(sample.seconds)} sn konuşma ({sample.source})
      </span>
    );
  };

  const cancelButton = <button type="button" onClick={onCancel} className={buttonCls}>Vazgeç</button>;

  return (
    <main className="flex flex-1 flex-col items-center p-8 text-zinc-700 dark:text-zinc-300">
      <div className="flex w-full max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold text-zinc-900 dark:text-zinc-100">Ses örnekleri</h1>
          <button type="button" onClick={onClose} className={buttonCls}>Kuruluma dön</button>
        </header>

        <section className={cardCls}>
          <h2 className={headingCls}>1. Mikrofonu hazırlayın</h2>
          <p className="text-sm">Mikrofonu seçin, dinlemeyi başlatın ve kimse konuşmazken ortam gürültüsünü ölçün.</p>
          {children}
        </section>

        <section ref={peopleRef} className={cardCls}>
          <h2 className={headingCls}>2. Sırayla metni okuyun</h2>
          <p className="text-sm">
            Önce sunucu, sonra konuk okusun. Biri okurken diğeri sessiz olsun. Normal konuşma sesinizi kullanın,
            takılırsanız devam edin. Örnekleri oturumda kullanacağınız mikrofonla alın: başka bir mikrofon veya dosya
            sesleri karıştırabilir.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {PEOPLE.map(({ role, label }) => (
              <div
                key={role}
                className={`flex flex-col gap-2 rounded-lg border-2 p-3 ${
                  reader?.role === role ? 'border-blue-500' : 'border-zinc-200 dark:border-zinc-700'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-lg font-medium">{label}</span>
                  {progress?.role === role ? (
                    cancelButton
                  ) : (
                    <>
                      <button type="button" onClick={() => onRecord(role)} disabled={!canRecord || !!progress} className={buttonCls}>
                        {samples[role] ? 'Yeniden al' : 'Örneği al'}
                      </button>
                      <button type="button" onClick={() => pickFile(role)} disabled={!!progress} className={buttonCls}>
                        Dosyadan al
                      </button>
                    </>
                  )}
                </div>
                <div className="text-sm">{renderStatus(role)}</div>
              </div>
            ))}
          </div>

          {samples.host && samples.guest && !progress && (
            <p className="font-medium text-green-600 dark:text-green-400">İki örnek de hazır. Kuruluma dönebilirsiniz.</p>
          )}

          <div ref={textRef} className="flex flex-col gap-4 rounded-lg bg-zinc-100 p-5 text-xl leading-snug text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
            {reader && progress && (
              // Stays in view while the text is scrolled
              <div className="sticky top-0 flex flex-col gap-2 bg-zinc-100 py-2 text-base dark:bg-zinc-800">
                <div className="flex items-center gap-4 font-semibold">
                  <span className="mr-auto">{reader.label} okuyor</span>
                  <span className="tabular-nums">{progress.seconds} / {target} sn</span>
                  {cancelButton}
                </div>
                <progress value={progress.seconds} max={target} aria-label={`${reader.label} ses örneği`} className="h-3 w-full" />
              </div>
            )}
            <p>
              {VOWELS} <span className="text-base text-zinc-500 dark:text-zinc-400">(Her sesi iki saniye uzatın.)</span>
            </p>
            <p>{STORY}</p>
            <ul className="gap-8 lg:columns-2">
              {SENTENCES.map((sentence) => (
                <li key={sentence} className="mb-1 break-inside-avoid">{sentence}</li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Süre yalnızca konuşma duyulunca ilerler ve dolunca örnek kendiliğinden biter. Metin daha önce biterse baştan
            okuyun. Sesiniz kaydedilmez, yalnızca ondan çıkan sayılar kullanılır. Sayfa yenilenince örnekler silinir.
          </p>
        </section>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = ''; // the same file can be picked again
          if (picked) onPickFile(pickingFor.current, picked);
        }}
      />
    </main>
  );
}
