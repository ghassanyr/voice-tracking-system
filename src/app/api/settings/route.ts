/**
 * GET /api/settings
 * Reads settings.json from the project root and returns it, with defaults for any missing key.
 * Creates settings.json from the defaults if it does not exist yet.
 * The browser cannot read files on disk, so the page asks this route instead.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { connection } from 'next/server';
import { DEFAULT_SETTINGS } from '@/settings/settings';

const SETTINGS_PATH = path.join(process.cwd(), 'settings.json');

export async function GET() {
  // Always read the file at request time, never a copy from build time
  await connection();

  let raw: string;
  try {
    raw = await fs.readFile(SETTINGS_PATH, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      // First run on this machine: create the file from the defaults
      await fs.writeFile(SETTINGS_PATH, JSON.stringify(DEFAULT_SETTINGS, null, 2) + '\n', 'utf8');
      return Response.json(DEFAULT_SETTINGS);
    }
    throw err;
  }

  try {
    const saved = JSON.parse(raw);
    return Response.json({ ...DEFAULT_SETTINGS, ...saved });
  } catch (err) {
    // Broken JSON: use the defaults, but never overwrite the user's file
    console.error('settings.json could not be parsed, using defaults.', err);
    return Response.json(DEFAULT_SETTINGS);
  }
}
