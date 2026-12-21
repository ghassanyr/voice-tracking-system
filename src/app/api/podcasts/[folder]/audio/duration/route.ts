/**
 * PUT /api/podcasts/<folder>/audio/duration
 * Writes the recording's duration into the header of audio.webm, so players can show the length
 * and seek. Called when the closing screen opens, after the last audio piece is saved.
 * Body: { durationMs, size }. `size` is how many bytes the browser has saved: if the file has
 * another size, nothing is written (409).
 * Returns: { size }, the file size afterwards (the header can grow by a few bytes).
 */
import { promises as fs } from 'fs';
import path from 'path';
import { AUDIO_FILE, existingFolder } from '@/podcasts/storage';
import { setWebmDuration } from '@/podcasts/webm-duration';

export async function PUT(request: Request, { params }: { params: Promise<{ folder: string }> }) {
  const dir = await existingFolder((await params).folder);
  if (!dir) return Response.json({ error: 'Podcast not found' }, { status: 404 });

  const body: unknown = await request.json().catch(() => null);
  const { durationMs, size } = (body ?? {}) as Record<string, unknown>;
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0 || !Number.isInteger(size)) {
    return Response.json({ error: 'Invalid duration' }, { status: 400 });
  }

  const file = path.join(dir, AUDIO_FILE);
  const current = await fs.stat(file).then((s) => s.size, () => 0);
  if (current !== size) return Response.json({ error: 'Audio file has an unexpected size', size: current }, { status: 409 });
  if (current === 0) return Response.json({ size: 0 }); // nothing recorded yet

  try {
    return Response.json({ size: await setWebmDuration(file, durationMs) });
  } catch (err) {
    // The audio itself is fine, only the header could not be changed
    console.error('Could not write the webm duration', err);
    return Response.json({ error: 'Could not write the duration' }, { status: 500 });
  }
}
