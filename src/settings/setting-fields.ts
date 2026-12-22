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

export type SettingSection = 'Kronometre' | 'Algılama' | 'Mikrofon ve ortam gürültüsü';
export const SETTING_SECTIONS: SettingSection[] = ['Kronometre', 'Algılama', 'Mikrofon ve ortam gürültüsü'];

interface FieldBase {
  section: SettingSection;
  label: string;
  /** One short line under the field */
  help?: string;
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
    section: 'Algılama',
    kind: 'choice',
    key: 'strategy',
    label: 'Algılama yöntemi',
    options: [
      { value: 'channel', label: 'Kanal tabanlı' },
      { value: 'voice', label: 'Ses tabanlı (henüz hazır değil)', disabled: true },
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
