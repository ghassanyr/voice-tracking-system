/**
 * Podcast folders on disk, used by the /api/podcasts routes (server only).
 *
 * podcasts/<sanitized title>/
 *   podcast.json  the setup and the guest time per question
 *   audio.webm    the recording, appended a few seconds at a time
 *
 * A folder is never overwritten: a duplicate title gets "-2", "-3" and so on.
 */
import { promises as fs } from 'fs';
import path from 'path';

export const PODCASTS_DIR = path.join(process.cwd(), 'podcasts');
export const PODCAST_JSON = 'podcast.json';
export const AUDIO_FILE = 'audio.webm';

/** What podcast.json holds */
export interface PodcastFile {
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Set when the closing screen is reached, cleared again if the host goes back */
  endedAt: string | null;
  /** null when the browser could not record webm */
  audioFile: string | null;
  /** Which recording channel holds whom. 'both' when the two voices arrive mixed: both sides are then the same */
  audioChannels: { left: 'host'; right: 'guest' } | { left: 'both'; right: 'both' };
  questions: { text: string; suggestedAnswerDuration: number; guestSeconds: number }[];
}

const MAX_NAME_LENGTH = 60;
const TURKISH: Record<string, string> = {
  ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u',
  Ç: 'c', Ğ: 'g', İ: 'i', I: 'i', Ö: 'o', Ş: 's', Ü: 'u',
};

/** "Yapay Zekâ: 1. Bölüm!" -> "yapay-zeka-1-bolum". Never empty. */
export function sanitizeTitle(title: string): string {
  const name = title
    .replace(/[çğıöşüÇĞİIÖŞÜ]/g, (c) => TURKISH[c])
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // accents such as â, é
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/-+$/, '');
  return name || 'podcast';
}

/** Only names that sanitizeTitle can produce, so a request can never reach outside podcasts/ */
const FOLDER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Creates a new, empty folder for the title and returns its name.
 * mkdir fails if the folder exists, so an existing podcast is never touched.
 */
export async function createPodcastFolder(title: string): Promise<string> {
  await fs.mkdir(PODCASTS_DIR, { recursive: true });
  const base = sanitizeTitle(title);
  for (let n = 1; n <= 1000; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    try {
      await fs.mkdir(path.join(PODCASTS_DIR, name));
      return name;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new Error(`No free folder name for "${base}"`);
}

/** The full path of an existing podcast folder, or null if the name is invalid or the folder is missing. */
export async function existingFolder(name: string): Promise<string | null> {
  if (!FOLDER_NAME.test(name)) return null;
  const dir = path.join(PODCASTS_DIR, name);
  try {
    return (await fs.stat(dir)).isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

/** Writes to a temporary file first, so a crash never leaves a half written file. */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, file);
}
