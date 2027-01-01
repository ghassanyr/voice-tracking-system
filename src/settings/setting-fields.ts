/**
 * The settings shown on the settings page, and the values each one accepts.
 * The page is built from this list, and the server checks every saved value against it.
 *
 * To add a setting:
 * 1. Add it to AppSettings and DEFAULT_SETTINGS in settings.ts.
 * 2. Add one entry here. The settings page and the server pick it up on their own.
 */
import type { AppSettings } from '@/settings/settings';

type NumberKey = { [K in keyof AppSettings]: AppSettings[K] extends number ? K : never }[keyof AppSettings];
type ChoiceKey = { [K in keyof AppSettings]: AppSettings[K] extends string ? K : never }[keyof AppSettings];

export type SettingSection =
  | 'Kronometre'
  | 'Soru geçişi'
  | 'Algılama'
  | 'Ses tabanlı yöntem'
  | 'Mikrofon ve ortam gürültüsü';
export const SETTING_SECTIONS: SettingSection[] = [
  'Kronometre',
  'Soru geçişi',
  'Algılama',
  'Ses tabanlı yöntem',
  'Mikrofon ve ortam gürültüsü',
];

/** Help for the values a voice sample is learned with */
const RETAKE = 'Ses örnekleri yeniden alınınca geçerli olur.';

interface FieldBase {
  section: SettingSection;
  label: string;
  /** One short line under the field */
  help?: string;
  /** Cannot be changed while a session is running */
  setupOnly?: boolean;
}
export interface NumberField extends FieldBase {
  kind: 'number';
  key: NumberKey;
  min: number;
  max?: number;
  step: number;
}
export interface ChoiceField extends FieldBase {
  kind: 'choice';
  key: ChoiceKey;
  options: { value: string; label: string; disabled?: boolean }[];
}
export type SettingField = NumberField | ChoiceField;

export const SETTING_FIELDS: SettingField[] = [
  {
    section: 'Kronometre',
    kind: 'number',
    key: 'yellowRemainingSeconds',
    label: 'Sarı renk: kalan süre (saniye)',
    help: 'Hedefe bu kadar saniye kalınca kronometre sarı olur.',
    min: 0,
    step: 1,
  },
  {
    section: 'Soru geçişi',
    kind: 'choice',
    key: 'autoAdvance',
    label: 'Otomatik ilerleme',
    help: 'Konuk cevap verdikten sonra sunucu konuşunca sonraki soruya geçilir. Son soruyu siz bitirirsiniz.',
    options: [
      { value: 'off', label: 'Kapalı' },
      { value: 'on', label: 'Açık' },
    ],
  },
  {
    section: 'Soru geçişi',
    kind: 'number',
    key: 'autoAdvanceSeconds',
    label: 'Otomatik ilerleme süresi (saniye)',
    help: 'Sunucu bu kadar konuşunca geçilir. Başlangıç toleransından önce geçilmez.',
    min: 1,
    max: 60,
    step: 0.5,
  },
  {
    section: 'Algılama',
    kind: 'choice',
    key: 'strategy',
    label: 'Algılama yöntemi',
    help: 'Kanal tabanlı: herkesin sesi ayrı kanalda. Ses tabanlı: iki ses tek kanalda karışık.',
    setupOnly: true,
    options: [
      { value: 'channel', label: 'Kanal tabanlı' },
      { value: 'voice', label: 'Ses tabanlı' },
    ],
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'startToleranceSeconds',
    label: 'Başlangıç toleransı (saniye)',
    help: 'Konuşma bu kadar sürünce onaylanır.',
    min: 0,
    max: 10,
    step: 0.1,
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'endToleranceSeconds',
    label: 'Bitiş toleransı (saniye)',
    help: 'Sessizlik bu kadar sürünce konuşma biter.',
    min: 0,
    max: 10,
    step: 0.1,
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'maxSpeechGapSeconds',
    label: 'Kısa ses arası (saniye)',
    help: 'Onaylanmamış bir ses bundan uzun kesilirse unutulur.',
    min: 0,
    max: 5,
    step: 0.1,
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'bleedRatio',
    label: 'Mikrofon sızıntısı oranı',
    help: 'Bir kanal diğerinden bu kat yüksekse diğerindeki ses sızıntı sayılır.',
    min: 1,
    max: 20,
    step: 0.1,
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'setupCheckSeconds',
    label: 'Kurulum kontrolü süresi (saniye)',
    help: 'Kurulum kontrolü her kişiden bu kadar konuşma ister.',
    min: 1,
    max: 30,
    step: 0.5,
  },
  {
    section: 'Algılama',
    kind: 'number',
    key: 'setupCheckRatio',
    label: 'Kurulum kontrolü oranı',
    help: 'Herkes kendi kanalında bu kat yüksekse kanallar ayrı sayılır.',
    min: 1.1,
    max: 20,
    step: 0.1,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceSampleSeconds',
    label: 'Ses örneği süresi (saniye)',
    help: 'Her kişiden bu kadar konuşma istenir.',
    setupOnly: true,
    min: 10,
    max: 120,
    step: 5,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceWindowSeconds',
    label: 'Ses karşılaştırma süresi (saniye)',
    help: 'Uzun süre daha doğru ama daha geç karar verir. Ekrandaki kronometre bunun yarısı kadar geriden gelir.',
    setupOnly: true,
    min: 1,
    max: 6,
    step: 0.5,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceMinSpeechSeconds',
    label: 'En kısa konuşma (saniye)',
    help: 'Karşılaştırma süresinde bundan az konuşma varsa tık veya öksürük sayılır.',
    setupOnly: true,
    min: 0.05,
    max: 2,
    step: 0.05,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voicePitchDifference',
    label: 'Ses perdesi farkı',
    help: 'İki örneğin perdesi normal değişimin bu katından fazla farklıysa perde de kullanılır.',
    setupOnly: true,
    min: 0,
    max: 5,
    step: 0.1,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voicePitchClarity',
    label: 'Perde netliği (0 ile 1 arası)',
    help: `Perde bundan az netse kullanılmaz. ${RETAKE}`,
    setupOnly: true,
    min: 0.5,
    max: 0.99,
    step: 0.01,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voicePitchMinHz',
    label: 'En düşük perde (Hz)',
    help: RETAKE,
    setupOnly: true,
    min: 40,
    max: 150,
    step: 5,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voicePitchMaxHz',
    label: 'En yüksek perde (Hz)',
    help: RETAKE,
    setupOnly: true,
    min: 200,
    max: 800,
    step: 10,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceMinSampleSeconds',
    label: 'Örnekte en az konuşma (saniye)',
    help: `Dosyadan alınan örnek daha önce biterse en az bu kadar konuşma gerekir. ${RETAKE}`,
    setupOnly: true,
    min: 1,
    max: 10,
    step: 1,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceMinPitchSeconds',
    label: 'Örnekte en az net perde (saniye)',
    help: `Daha azsa perde öğrenilmez, yalnızca ses rengi kullanılır. ${RETAKE}`,
    setupOnly: true,
    min: 0.5,
    max: 10,
    step: 0.5,
  },
  {
    section: 'Ses tabanlı yöntem',
    kind: 'number',
    key: 'voiceMinPitchSpread',
    label: 'En az perde değişimi (yarım ton)',
    help: `Çok düzgün okunan bir örnekte her küçük perde değişimi başka kişi sayılmasın diye. ${RETAKE}`,
    setupOnly: true,
    min: 0.1,
    max: 5,
    step: 0.1,
  },
  {
    section: 'Mikrofon ve ortam gürültüsü',
    kind: 'number',
    key: 'micSensitivity',
    label: 'Mikrofon hassasiyeti',
    help: 'Mikrofonlar yeniden başlatılınca geçerli olur.',
    min: 0.1,
    max: 10,
    step: 0.1,
  },
  {
    section: 'Mikrofon ve ortam gürültüsü',
    kind: 'number',
    key: 'ambientNoiseFloor',
    label: 'Gürültü eşiği (0 ile 1 arası)',
    help: '"Ortam gürültüsünü ölç" bunu kendisi ayarlar.',
    min: 0,
    max: 1,
    step: 0.001,
  },
  {
    section: 'Mikrofon ve ortam gürültüsü',
    kind: 'number',
    key: 'noiseMeasureSeconds',
    label: 'Gürültü ölçüm süresi (saniye)',
    min: 1,
    max: 30,
    step: 1,
  },
  {
    section: 'Mikrofon ve ortam gürültüsü',
    kind: 'number',
    key: 'noiseFloorMultiplier',
    label: 'Gürültü eşiği çarpanı',
    help: 'Ölçülen gürültü bu sayıyla çarpılıp eşik yapılır.',
    min: 1,
    max: 20,
    step: 0.1,
  },
];

/** Whether `value` is an allowed value for the setting `key`. Unknown keys are not allowed. */
export function isValidSettingValue(key: string, value: unknown): boolean {
  const field = SETTING_FIELDS.find((f) => f.key === key);
  if (!field) return false;
  if (field.kind === 'choice') return field.options.some((o) => o.value === value && !o.disabled);
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= field.min &&
    (field.max === undefined || value <= field.max)
  );
}
