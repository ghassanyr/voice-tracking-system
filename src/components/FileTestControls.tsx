'use client';

import React from 'react';
import type { FileState } from '@/audio/use-audio-input';

export interface FileTestProps {
  file: FileState;
  /** Both voices are mixed in the file, instead of one per channel */
  mixed: boolean;
  onPick: (file: File) => void;
  onRestart: () => void;
  onStop: () => void;
}

const buttonCls =
  'rounded border border-zinc-400 px-3 py-1 hover:bg-zinc-500/20 disabled:cursor-not-allowed disabled:opacity-40 ' +
  'disabled:hover:bg-transparent';

/** Test mode with a recorded file: host left and guest right, or both voices mixed for the voice strategy. */
export default function FileTestControls({ file, mixed, onPick, onRestart, onStop }: FileTestProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  // Buttons lose focus after a click, so a later Space press on the session screen never clicks them again
  return (
    <div
      onClickCapture={(e) => (e.target as HTMLElement).blur()}
      className="flex flex-wrap items-center justify-center gap-2 text-sm">
      <span>Ses dosyası ({mixed ? 'iki ses karışık' : 'sol: sunucu, sağ: konuk'}):</span>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = ''; // the same file can be picked again
          if (picked) onPick(picked);
        }}
      />
      <button type="button" className={buttonCls} onClick={() => inputRef.current?.click()}>
        Dosya seç
      </button>
      <button type="button" className={buttonCls} onClick={onRestart} disabled={!file.name || !!file.error}>
        Baştan oynat
      </button>
      <button type="button" className={buttonCls} onClick={onStop} disabled={!file.active}>
        Durdur
      </button>
      {file.name && (
        <span>
          {file.name}
          {file.active && (file.playing ? ' (oynatılıyor)' : ' (bitti)')}
        </span>
      )}
      {file.error && <span className="text-red-500">{file.error}</span>}
    </div>
  );
}
