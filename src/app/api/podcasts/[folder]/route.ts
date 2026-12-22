/**
 * PUT /api/podcasts/<folder>
 * Saves the guest time per question. Called on every question change and when the session ends,
 * so a crash loses at most the current question.
 * Body: { guestSeconds: number[], finished: boolean, endedAt?: string }
 * `endedAt` is when the closing screen opened. It is sent because a failed save is tried again
 * later, and the time of that retry is not the end of the session.
 * Only the times and the end time change: the setup written at the start is kept as it is.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { PODCAST_JSON, existingFolder, writeJsonAtomic, type PodcastFile } from '@/podcasts/storage';

export async function PUT(request: Request, { params }: { params: Promise<{ folder: string }> }) {
  const dir = await existingFolder((await params).folder);
  if (!dir) return Response.json({ error: 'Podcast not found' }, { status: 404 });

  const body: unknown = await request.json().catch(() => null);
  const { guestSeconds, finished, endedAt } = (body ?? {}) as Record<string, unknown>;
  if (
    !Array.isArray(guestSeconds) ||
    !guestSeconds.every((s) => Number.isFinite(s) && s >= 0) ||
    typeof finished !== 'boolean'
  ) {
    return Response.json({ error: 'Invalid progress' }, { status: 400 });
  }

  const file = path.join(dir, PODCAST_JSON);
  const data: PodcastFile = JSON.parse(await fs.readFile(file, 'utf8'));
  if (guestSeconds.length !== data.questions.length) {
    return Response.json({ error: 'Question count does not match' }, { status: 400 });
  }

  const now = new Date().toISOString();
  data.questions.forEach((q, i) => {
    q.guestSeconds = Math.round(guestSeconds[i] * 10) / 10;
  });
  data.updatedAt = now;
  const sentEnd = typeof endedAt === 'string' && !Number.isNaN(Date.parse(endedAt)) ? new Date(endedAt).toISOString() : null;
  data.endedAt = finished ? (sentEnd ?? now) : null;
  await writeJsonAtomic(file, data);
  return Response.json({ ok: true });
}
