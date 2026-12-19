/**
 * Records the session (audio only) and saves it into the podcast's folder while it runs.
 *
 * - When the session starts, the server creates the folder and podcast.json.
 * - MediaRecorder hands over a piece every few seconds. Each piece is sent to the server and
 *   appended to audio.webm, in order, so a crash or a closed tab loses only the last seconds.
 *   A piece that fails is tried again until it is saved.
 * - The guest time per question is saved on every question change and at the end.
 * - On the closing screen the recording pauses. If the host goes back, it continues in the same file.
 */
import type { Question } from '@/session/types';

export type RecordingState = 'idle' | 'starting' | 'recording' | 'paused' | 'error';
export interface RecordingStatus {
  state: RecordingState;
  /** The podcast's folder name under podcasts/ */
  folder?: string;
  /** Shown on the session screen */
  error?: string;
}

/** How often MediaRecorder hands over a piece of audio */
const PIECE_MS = 3000;
/** Wait before trying a failed piece again */
const RETRY_MS = 2000;
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm'];

class FatalRecordingError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class PodcastRecorder {
  private recorder: MediaRecorder | null = null;
  private folder: string | null = null;
  private stopped = false;
  private failed = false;
  /** 'recording' or 'paused': what to show again once a failed save succeeds */
  private base: 'recording' | 'paused' = 'recording';

  /** Audio pieces not saved yet, oldest first */
  private pieces: Blob[] = [];
  private sending = false;
  /** Bytes already saved to audio.webm */
  private savedBytes = 0;

  /** Latest guest times, kept until the folder exists */
  private progress: { guestSeconds: number[]; finished: boolean } | null = null;
  private progressChain: Promise<void> = Promise.resolve();

  constructor(private onStatus: (status: RecordingStatus) => void) {}

  /**
   * Creates the podcast folder and starts recording.
   * @param getStream The stream to record: host on the left channel, guest on the right
   */
  async start(setup: { title: string; questions: Question[] }, getStream: () => Promise<MediaStream>) {
    this.onStatus({ state: 'starting' });
    try {
      const mimeType = MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new FatalRecordingError('Bu tarayıcı webm ses kaydını desteklemiyor. Chrome kullanın.');

      const res = await fetch('/api/podcasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: setup.title,
          questions: setup.questions.map((q) => ({ text: q.text, suggestedAnswerDuration: q.suggestedAnswerDuration })),
        }),
      });
      if (!res.ok) throw new FatalRecordingError('Podcast klasörü oluşturulamadı.');
      this.folder = ((await res.json()) as { folder: string }).folder;

      const stream = await getStream();
      if (this.stopped) return;

      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.addPiece(e.data);
      };
      recorder.onerror = (e) => {
        console.error('MediaRecorder error', e);
        this.fail('Ses kaydı durdu.');
      };
      recorder.start(PIECE_MS);
      this.recorder = recorder;
      this.emit();

      // Times reported before the folder existed
      if (this.progress) this.sendProgress(this.progress);
    } catch (err) {
      console.error('Could not start the recording', err);
      this.fail(err instanceof FatalRecordingError ? err.message : 'Ses kaydı başlatılamadı.');
    }
  }

  /** Saves the guest time per question (milliseconds, one per question) into podcast.json. */
  saveProgress(guestMs: number[], finished: boolean) {
    this.progress = { guestSeconds: guestMs.map((ms) => ms / 1000), finished };
    if (this.folder) this.sendProgress(this.progress);
  }

  /** Closing screen: saves what is recorded so far and pauses. */
  pause() {
    this.base = 'paused';
    if (this.recorder?.state === 'recording') {
      this.recorder.requestData();
      this.recorder.pause();
    }
    this.emit();
  }

  /** Back from the closing screen: continues in the same file. */
  resume() {
    this.base = 'recording';
    if (this.recorder?.state === 'paused') this.recorder.resume();
    this.emit();
  }

  /** Ends the recording. Pieces still waiting are saved. */
  stop() {
    this.stopped = true;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private emit(error?: string) {
    if (this.failed) return;
    if (error) this.onStatus({ state: 'error', folder: this.folder ?? undefined, error });
    else if (this.recorder) this.onStatus({ state: this.base, folder: this.folder ?? undefined });
  }

  private fail(error: string) {
    this.emit(error);
    this.failed = true;
    this.stopped = true;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  private addPiece(piece: Blob) {
    this.pieces.push(piece);
    void this.sendPieces();
  }

  /** Sends the waiting pieces one at a time, in order. */
  private async sendPieces() {
    if (this.sending) return;
    this.sending = true;
    while (this.pieces.length > 0 && !this.failed) {
      const piece = this.pieces[0];
      try {
        const res = await fetch(`/api/podcasts/${this.folder}/audio?offset=${this.savedBytes}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: piece,
        });
        if (res.status === 409 || res.status === 404) {
          throw new FatalRecordingError('Ses dosyası beklenmedik şekilde değişti, kayıt durduruldu.');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.savedBytes += piece.size;
        this.pieces.shift();
        this.emit();
      } catch (err) {
        if (err instanceof FatalRecordingError) {
          this.fail(err.message);
          break;
        }
        console.error('Could not save an audio piece, trying again', err);
        this.emit('Ses kaydedilemiyor, tekrar deneniyor…');
        await sleep(RETRY_MS);
      }
    }
    this.sending = false;
  }

  private sendProgress(progress: { guestSeconds: number[]; finished: boolean }) {
    const folder = this.folder;
    this.progressChain = this.progressChain.then(async () => {
      try {
        const res = await fetch(`/api/podcasts/${folder}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(progress),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (err) {
        // The next question change sends all times again
        console.error('Could not save the guest times', err);
      }
    });
  }
}
