/**
 * POST /api/podcasts/<folder>/audio?offset=<bytes>
 * Appends one recorded piece (a few seconds of webm) to the podcast's audio file.
 * `offset` is how many bytes the browser has sent before this piece. It keeps the file intact:
 * - the file has exactly `offset` bytes: the piece is appended
 * - the file already ends with this piece (a retry after a lost answer): nothing is written
 * - anything else: 409, nothing is written
 */
import { promises as fs } from 'fs';
import path from 'path';
import { AUDIO_FILE, existingFolder } from '@/podcasts/storage';

async function fileSize(file: string): Promise<number> {
  try {
    return (await fs.stat(file)).size;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw err;
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ folder: string }> }) {
  const dir = await existingFolder((await params).folder);
  if (!dir) return Response.json({ error: 'Podcast not found' }, { status: 404 });

  const offset = Number(new URL(request.url).searchParams.get('offset'));
  const data = Buffer.from(await request.arrayBuffer());
  if (!Number.isInteger(offset) || offset < 0 || data.length === 0) {
    return Response.json({ error: 'Invalid audio piece' }, { status: 400 });
  }

  const file = path.join(dir, AUDIO_FILE);
  const size = await fileSize(file);
  if (size === offset) {
    await fs.appendFile(file, data);
  } else if (size !== offset + data.length) {
    return Response.json({ error: 'Audio file has an unexpected size', size }, { status: 409 });
  }
  return Response.json({ size: offset + data.length });
}
