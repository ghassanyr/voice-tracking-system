/**
 * Records the session (audio only) and saves it into the podcast's folder while it runs.
 *
 * - When the session starts, the server creates the folder and podcast.json. This happens even if
 *   the browser cannot record webm: the guest times are then saved without audio.
 * - MediaRecorder hands over a piece every few seconds. Each piece is sent to the server and
 *   appended to audio.webm, in order, so a crash or a closed tab loses only the last seconds.
 *   A piece that fails is tried again until it is saved.
 * - The guest time per question is saved on every question change and at the end. A save that
 *   fails is tried again until it succeeds, and the screen says so meanwhile.
 * - On the closing screen the recording pauses and the duration is written into the file's
 *   header, so players can seek in it. If the host goes back, it continues in the same file.
 * - "Kayıt" is only shown once audio has really been saved, and a warning appears if no audio
 *   arrives for a while.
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
/** No piece for this long while recording means the recording is not working */
const NO_DATA_MS = 3 * PIECE_MS;
/** Wait before trying a failed request again */
const RETRY_MS = 2000;
/**
 * The server may refuse to write the duration (for example a header it cannot read). It is then
 * given up after this many answers, so the audio after it is still saved. The duration is only a
 * convenience for players, the audio itself is fine.
 */
const DURATION_TRIES = 3;
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm'];

const MESSAGES = {
  noWebm: 'Bu tarayıcı webm ses kaydını desteklemiyor. Süreler kaydediliyor, ses kaydedilmiyor. Chrome kullanın.',
  noFolder: 'Podcast klasörü oluşturulamıyor, tekrar deneniyor…',
  recorderStopped: 'Ses kaydı durdu. Süreler kaydedilmeye devam ediyor.',
  fileChanged: 'Ses dosyası beklenmedik şekilde değişti, ses kaydı durduruldu.',
  noData: 'Ses kaydı veri üretmiyor.',
  pieceRetry: 'Ses kaydedilemiyor, tekrar deneniyor…',
  progressRetry: 'Süreler kaydedilemiyor, tekrar deneniyor…',
};

class FatalAudioError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Work for the audio queue, done strictly in order */
type AudioTask = { kind: 'piece'; data: Blob } | { kind: 'duration'; ms: number };

export class PodcastRecorder {
  private recorder: MediaRecorder | null = null;
  private folder: string | null = null;
  private stopped = false;
  /** 'recording' or 'paused': what the session asks for */
  private base: 'recording' | 'paused' = 'recording';

  // Problems, shown on the screen in this order of importance
  private folderError = false;
  /** The audio cannot be recorded at all. The times are still saved. */
  private audioError: string | null = null;
  private noData = false;
  private pieceRetry = false;
  private progressRetry = false;

  // Audio
  private tasks: AudioTask[] = [];
  private sendingAudio = false;
  /** Bytes already saved to audio.webm */
  private savedBytes = 0;
  /** At least one piece is saved: only then is "Kayıt" shown */
  private audioSaved = false;
  private lastPieceAt = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  /** Time recorded so far, without pauses, for the duration in the file's header */
  private recordedMs = 0;
  private runningSince: number | null = null;
  /** The duration is written after the last piece of the pause, see pause() */
  private durationPending = false;

  // Guest times
  /** The newest times not saved yet */
  private progress: { guestSeconds: number[]; finished: boolean; endedAt: string | null } | null = null;
  private sendingProgress = false;

  constructor(private onStatus: (status: RecordingStatus) => void) {}

  /**
   * Creates the podcast folder and starts recording.
   * @param setup `mixed` is true when both voices are on both channels
   * @param getStream The stream to record: host on the left channel, guest on the right, or both mixed
   */
  async start(
    setup: { title: string; questions: Question[]; mixed: boolean },
    getStream: () => Promise<MediaStream>
  ) {
    this.emit();
    const mimeType = MIME_TYPES.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
    if (!mimeType) this.audioError = MESSAGES.noWebm;

    // 1. The folder and podcast.json, with or without audio
    const body = JSON.stringify({
      title: setup.title,
      questions: setup.questions.map((q) => ({ text: q.text, suggestedAnswerDuration: q.suggestedAnswerDuration })),
      audio: Boolean(mimeType),
      mixed: setup.mixed,
    });
    while (!this.folder && !this.stopped) {
      try {
        const res = await fetch('/api/podcasts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.folder = ((await res.json()) as { folder: string }).folder;
        this.folderError = false;
      } catch (err) {
        console.error('Could not create the podcast folder, trying again', err);
        this.folderError = true;
        this.emit();
        await sleep(RETRY_MS);
      }
    }
    if (!this.folder) return;
    this.emit();
    if (this.progress) void this.sendProgress(); // times reported before the folder existed

    // 2. The audio
    if (!mimeType || this.stopped) return;
    try {
      const stream = await getStream();
      if (this.stopped) return;
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          this.lastPieceAt = performance.now();
          if (this.noData) {
            this.noData = false;
            this.emit();
          }
          this.addTask({ kind: 'piece', data: e.data });
        }
        this.queueDuration();
      };
      recorder.onerror = (e) => {
        console.error('MediaRecorder error', e);
        this.stopAudio(MESSAGES.recorderStopped);
      };
      recorder.start(PIECE_MS);
      this.recorder = recorder;
      this.runningSince = performance.now();
      this.lastPieceAt = performance.now();
      this.watchdog = setInterval(() => this.checkData(), 1000);
      // The session may already be on the closing screen
      if (this.base === 'paused') this.pause();
    } catch (err) {
      console.error('Could not start the audio recording', err);
      this.stopAudio(MESSAGES.recorderStopped);
    }
  }

  /** Saves the guest time per question (milliseconds, one per question) into podcast.json. */
  saveProgress(guestMs: number[], finished: boolean) {
    // The end time is taken now, so a save that only succeeds later still has the right time
    this.progress = {
      guestSeconds: guestMs.map((ms) => ms / 1000),
      finished,
      endedAt: finished ? new Date().toISOString() : null,
    };
    void this.sendProgress();
  }

  /** Closing screen: saves what is recorded so far, pauses and writes the duration into the file. */
  pause() {
    this.base = 'paused';
    const recorder = this.recorder;
    if (recorder?.state === 'recording') {
      recorder.requestData();
      recorder.pause();
      if (this.runningSince !== null) this.recordedMs += performance.now() - this.runningSince;
      this.runningSince = null;
      // The last piece arrives in a dataavailable event after requestData. The duration is queued
      // right after it, so it is written once all audio is in the file. The timeout is a fallback
      // in case that event never comes.
      this.durationPending = true;
      setTimeout(() => this.queueDuration(), 1000);
    }
    this.emit();
  }

  private queueDuration() {
    if (!this.durationPending) return;
    this.durationPending = false;
    this.addTask({ kind: 'duration', ms: this.recordedMs });
  }

  /** Back from the closing screen: continues in the same file. */
  resume() {
    this.base = 'recording';
    if (this.recorder?.state === 'paused') {
      this.recorder.resume();
      this.runningSince = performance.now();
      this.lastPieceAt = performance.now();
    }
    this.emit();
  }

  /** Ends the recording. Pieces and times still waiting are saved. */
  stop() {
    this.stopped = true;
    if (this.watchdog) clearInterval(this.watchdog);
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }

  // ---------- Status ----------

  private emit() {
    const folder = this.folder ?? undefined;
    const error =
      (this.folderError && MESSAGES.noFolder) ||
      this.audioError ||
      (this.noData && MESSAGES.noData) ||
      (this.pieceRetry && MESSAGES.pieceRetry) ||
      (this.progressRetry && MESSAGES.progressRetry) ||
      undefined;
    if (error) this.onStatus({ state: 'error', folder, error });
    else if (this.base === 'paused' && this.folder) this.onStatus({ state: 'paused', folder });
    else if (this.audioSaved) this.onStatus({ state: 'recording', folder });
    else this.onStatus({ state: 'starting', folder });
  }

  /** Warns if no audio has arrived for a while during recording. */
  private checkData() {
    const silent = this.recorder?.state === 'recording' && performance.now() - this.lastPieceAt > NO_DATA_MS;
    if (silent !== this.noData) {
      this.noData = silent;
      this.emit();
    }
  }

  /** The audio cannot go on. The guest times are still saved. */
  private stopAudio(message: string) {
    this.audioError = message;
    this.tasks = [];
    if (this.watchdog) clearInterval(this.watchdog);
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      recorder.stop();
    }
    this.emit();
  }

  // ---------- Audio ----------

  private addTask(task: AudioTask) {
    if (this.audioError) return;
    this.tasks.push(task);
    void this.sendAudio();
  }

  /** Does the audio tasks one at a time, in order, trying each again until it succeeds. */
  private async sendAudio() {
    if (this.sendingAudio) return;
    this.sendingAudio = true;
    /** Error answers from the server for the duration task at the front of the queue */
    let durationRefusals = 0;
    while (this.tasks.length > 0 && !this.audioError) {
      const task = this.tasks[0];
      try {
        const res =
          task.kind === 'piece'
            ? await fetch(`/api/podcasts/${this.folder}/audio?offset=${this.savedBytes}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: task.data,
              })
            : await fetch(`/api/podcasts/${this.folder}/audio/duration`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ durationMs: task.ms, size: this.savedBytes }),
              });
        if (res.status === 409 || res.status === 404) throw new FatalAudioError(MESSAGES.fileChanged);
        if (!res.ok && task.kind === 'duration' && ++durationRefusals >= DURATION_TRIES) {
          // The server answered, so the file is unchanged: skip the duration and go on with the audio
          console.error(`Could not write the duration (HTTP ${res.status}), skipping it`);
          durationRefusals = 0;
          this.tasks.shift();
          this.pieceRetry = false;
          this.emit();
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        // The server says how big the file is now. Writing the duration can make it a few bytes longer.
        this.savedBytes = ((await res.json()) as { size: number }).size;
        this.tasks.shift();
        durationRefusals = 0;
        if (task.kind === 'piece') this.audioSaved = true;
        this.pieceRetry = false;
        this.emit();
      } catch (err) {
        if (err instanceof FatalAudioError) {
          this.stopAudio(err.message);
          break;
        }
        console.error('Could not save the audio, trying again', err);
        this.pieceRetry = true;
        this.emit();
        await sleep(RETRY_MS);
      }
    }
    this.sendingAudio = false;
  }

  // ---------- Guest times ----------

  /**
   * Sends the newest times until they are saved. Older times that were never saved are skipped:
   * the newest ones include them.
   */
  private async sendProgress() {
    if (this.sendingProgress || !this.folder) return;
    this.sendingProgress = true;
    while (this.progress) {
      const progress = this.progress;
      try {
        const res = await fetch(`/api/podcasts/${this.folder}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(progress),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (this.progress === progress) this.progress = null;
        if (this.progressRetry) {
          this.progressRetry = false;
          this.emit();
        }
      } catch (err) {
        console.error('Could not save the guest times, trying again', err);
        this.progressRetry = true;
        this.emit();
        await sleep(RETRY_MS);
      }
    }
    this.sendingProgress = false;
  }
}
