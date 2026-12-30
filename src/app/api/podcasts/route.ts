/**
 * POST /api/podcasts
 * Called when a session starts. Creates the podcast's own folder and its podcast.json.
 * Body: { title, questions: [{ text, suggestedAnswerDuration }], audio, mixed }
 * `audio` is false when the browser cannot record webm: the times are then saved without audio.
 * `mixed` is true when both voices are on both recording channels.
 * Returns: { folder }
 */
import path from 'path';
import {
  AUDIO_FILE,
  PODCAST_JSON,
  PODCASTS_DIR,
  createPodcastFolder,
  writeJsonAtomic,
  type PodcastFile,
} from '@/podcasts/storage';

function isSetup(
  body: unknown
): body is {
  title: string;
  questions: { text: string; suggestedAnswerDuration: number }[];
  audio?: boolean;
  mixed?: boolean;
} {
  if (typeof body !== 'object' || body === null) return false;
  const { title, questions, audio, mixed } = body as Record<string, unknown>;
  return (
    typeof title === 'string' &&
    (audio === undefined || typeof audio === 'boolean') &&
    (mixed === undefined || typeof mixed === 'boolean') &&
    Array.isArray(questions) &&
    questions.length > 0 &&
    questions.every(
      (q) =>
        typeof q?.text === 'string' &&
        Number.isFinite(q?.suggestedAnswerDuration) &&
        q.suggestedAnswerDuration >= 0
    )
  );
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isSetup(body)) return Response.json({ error: 'Invalid podcast setup' }, { status: 400 });

  const folder = await createPodcastFolder(body.title);
  const now = new Date().toISOString();
  const data: PodcastFile = {
    title: body.title,
    createdAt: now,
    updatedAt: now,
    endedAt: null,
    audioFile: body.audio === false ? null : AUDIO_FILE,
    audioChannels: body.mixed ? { left: 'both', right: 'both' } : { left: 'host', right: 'guest' },
    questions: body.questions.map((q) => ({
      text: q.text,
      suggestedAnswerDuration: q.suggestedAnswerDuration,
      guestSeconds: 0,
    })),
  };
  await writeJsonAtomic(path.join(PODCASTS_DIR, folder, PODCAST_JSON), data);
  return Response.json({ folder });
}
