'use client';

import React from 'react';
import type { Question } from '@/session/types';

interface SetupScreenProps {
  onStart: (title: string, questions: Question[]) => void;
  /** Why the session cannot start yet, for something outside this form */
  blocked?: string;
}

const inputCls =
  'rounded border border-zinc-300 bg-white px-3 py-2 text-zinc-900 ' +
  'focus:outline-none focus:ring-2 focus:ring-blue-500 ' +
  'dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100';

// The setup form is kept as a draft in this browser, so a reload does not lose it.
// It is only a convenience: the podcast folder on disk is the real record.
const DRAFT_KEY = 'vts-setup-draft';

interface Draft {
  title: string;
  questions: Question[];
}

/** Reads the saved draft. Returns an empty draft if there is none or it cannot be read. */
function readDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return { title: '', questions: [] };
    const saved = JSON.parse(raw);
    const questions = Array.isArray(saved?.questions)
      ? saved.questions.filter(
          (q: Question) =>
            typeof q?.id === 'string' &&
            typeof q.text === 'string' &&
            typeof q.suggestedAnswerDuration === 'number'
        )
      : [];
    return { title: typeof saved?.title === 'string' ? saved.title : '', questions };
  } catch {
    return { title: '', questions: [] };
  }
}

/** Highest number used in ids like "q12", so new ids never repeat a restored one. */
function highestId(questions: Question[]): number {
  return questions.reduce((max, q) => Math.max(max, Number(q.id.slice(1)) || 0), 0);
}

/**
 * Podcast setup: title, questions and a suggested answer duration per question.
 * Rendered in the browser only (see page.tsx), because it reads the draft on first render.
 */
export default function SetupScreen({ onStart, blocked }: SetupScreenProps) {
  const [draft] = React.useState(readDraft);
  const [title, setTitle] = React.useState(draft.title);
  const [questions, setQuestions] = React.useState<Question[]>(draft.questions);
  const nextId = React.useRef(highestId(draft.questions));

  // Save the draft on every change
  React.useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, questions }));
    } catch {
      // Storage blocked (for example a private window): the form still works, it is just not saved
    }
  }, [title, questions]);

  const clearAll = () => {
    if (!window.confirm('Başlık ve tüm sorular silinsin mi?')) return;
    setTitle('');
    setQuestions([]);
  };

  const addQuestion = () => {
    nextId.current += 1;
    const id = `q${nextId.current}`;
    // A new question starts with the previous question's duration
    setQuestions((qs) => [
      ...qs,
      { id, text: '', suggestedAnswerDuration: qs.at(-1)?.suggestedAnswerDuration ?? 0 },
    ]);
  };

  const updateQuestion = (id: string, change: Partial<Question>) =>
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...change } : q)));

  const deleteQuestion = (id: string) => setQuestions((qs) => qs.filter((q) => q.id !== id));

  const ready =
    title.trim() !== '' &&
    questions.length > 0 &&
    questions.every(
      (q) =>
        q.text.trim() !== '' &&
        Number.isInteger(q.suggestedAnswerDuration) &&
        q.suggestedAnswerDuration >= 1
    );

  const start = () =>
    onStart(
      title.trim(),
      questions.map((q) => ({ ...q, text: q.text.trim() }))
    );

  return (
    <section className="w-full max-w-3xl text-left">
      <h2 className="mb-4 text-2xl font-semibold dark:text-zinc-100">Podcast kurulumu</h2>

      <label className="mb-6 flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
        Başlık
        <input
          className={inputCls}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Podcast başlığı"
        />
      </label>

      <h3 className="mb-2 text-lg font-medium dark:text-zinc-100">Sorular</h3>
      {questions.length === 0 && (
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">Henüz soru yok.</p>
      )}

      <ol className="mb-3 flex flex-col gap-3">
        {questions.map((q, i) => (
          <li
            key={q.id}
            className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"
          >
            <span className="pt-2 font-semibold text-zinc-500 dark:text-zinc-400">{i + 1}.</span>
            <textarea
              className={`${inputCls} flex-1`}
              rows={2}
              value={q.text}
              placeholder="Soru metni"
              onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
            />
            <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
              Önerilen süre (dk)
              <input
                type="number"
                min={1}
                step={1}
                className={`${inputCls} w-28`}
                value={q.suggestedAnswerDuration || ''}
                onChange={(e) =>
                  updateQuestion(q.id, { suggestedAnswerDuration: Math.floor(Number(e.target.value)) })
                }
              />
            </label>
            <button
              type="button"
              onClick={() => deleteQuestion(q.id)}
              className="mt-5 rounded border border-red-400 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
            >
              Sil
            </button>
          </li>
        ))}
      </ol>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={addQuestion}
          className="rounded-md border border-zinc-400 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100 dark:border-zinc-500 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Soru ekle
        </button>
        <button
          type="button"
          onClick={clearAll}
          disabled={title === '' && questions.length === 0}
          className="ml-auto rounded-md border border-red-400 px-4 py-2 text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950"
        >
          Temizle
        </button>
      </div>

      {/* Always in view: the host presses it while already talking to the guest */}
      <div className="fixed inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 border-t border-zinc-200 bg-white px-4 py-3 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <button
          type="button"
          onClick={start}
          disabled={!ready || !!blocked}
          className="w-full max-w-md rounded-2xl bg-green-600 px-8 py-4 text-3xl font-bold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-green-600"
        >
          Oturumu başlat
        </button>
        {!ready ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Başlamak için başlık, en az bir soru ve her soru için metin ile süre (en az 1 dk) gerekli.
          </p>
        ) : (
          blocked && <p className="text-sm text-amber-600 dark:text-amber-400">{blocked}</p>
        )}
      </div>
    </section>
  );
}
