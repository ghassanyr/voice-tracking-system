/**
 * GET /api/settings
 * Reads settings.json from the project root and returns it, with defaults for any missing key.
 * Creates settings.json from the defaults if it does not exist yet.
 * The browser cannot read files on disk, so the page asks this route instead.
 *
 * PUT /api/settings
 * Changes the settings the app can edit and keeps everything else in the file.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { connection } from 'next/server';
import { DEFAULT_SETTINGS } from '@/settings/settings';

const SETTINGS_PATH = path.join(process.cwd(), 'settings.json');

/** The settings the app may write, with the values each one accepts */
const EDITABLE: Record<string, (value: number) => boolean> = {
  yellowRemainingSeconds: (v) => v >= 0,
  ambientNoiseFloor: (v) => v >= 0 && v <= 1,
};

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

export async function PUT(request: Request) {
  const change: unknown = await request.json().catch(() => null);
  const valid =
    typeof change === 'object' &&
    change !== null &&
    !Array.isArray(change) &&
    Object.entries(change).every(
      ([key, value]) => Object.hasOwn(EDITABLE, key) && Number.isFinite(value) && EDITABLE[key](value)
    );
  if (!valid) return Response.json({ error: 'Invalid settings' }, { status: 400 });

  let saved = {};
  try {
    saved = JSON.parse(await fs.readFile(SETTINGS_PATH, 'utf8'));
  } catch (err) {
    // A missing file is created below. A broken one belongs to the user: never overwrite it.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('settings.json could not be read, not saving.', err);
      return Response.json({ error: 'settings.json could not be read' }, { status: 409 });
    }
  }

  const next = { ...DEFAULT_SETTINGS, ...saved, ...(change as object) };
  await fs.writeFile(SETTINGS_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return Response.json(next);
}
