'use client';

import React from 'react';
import { createDetectionStrategy, type DetectionSettings } from '@/audio/detection';
import { type TestSignal, getTestSignalLevels } from '@/audio/test-audio-engine';

// Settings for detection strategy
const settings: DetectionSettings = {
  strategy: 'channel',
  micSensitivity: 1.0,
  startToleranceSeconds: 2.0,
  endToleranceSeconds: 2.0,
  ambientNoiseFloor: 0.01,
  yellowThresholdSeconds: 55,
};

type Role = 'host' | 'guest';
type Mic = { deviceId: string; label: string };
type RoleStatus = { state: 'idle' | 'starting' | 'active' | 'error'; error?: string };
type RoleNodes = {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  mute: GainNode;
};

const ROLES: Role[] = ['host', 'guest'];

// Shared dark-mode friendly classes
const selectCls =
  'rounded border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 ' +
  'focus:outline-none focus:ring-2 focus:ring-blue-500 ' +
  'dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:[color-scheme:dark]';
const optionCls = 'bg-white text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100';
const smallBtnCls =
  'rounded border border-zinc-300 px-2 py-1 text-xs text-blue-500 hover:bg-zinc-100 hover:text-blue-600 ' +
  'dark:border-zinc-600 dark:text-blue-400 dark:hover:bg-zinc-700 dark:hover:text-blue-300';

export default function Home() {
  const [speakerState, setSpeakerState] = React.useState<'host' | 'guest' | 'silence'>('silence');
  const [hostLevel, setHostLevel] = React.useState<number>(0);
  const [guestLevel, setGuestLevel] = React.useState<number>(0);
  const [testMode, setTestMode] = React.useState<'none' | 'host' | 'guest'>('none');

  // Microphones
  const [microphones, setMicrophones] = React.useState<Mic[]>([]);
  const [hostMic, setHostMic] = React.useState<Mic | null>(null);
  const [guestMic, setGuestMic] = React.useState<Mic | null>(null);
  const [status, setStatus] = React.useState<Record<Role, RoleStatus>>({
    host: { state: 'idle' },
    guest: { state: 'idle' },
  });
  const [tracking, setTracking] = React.useState<boolean>(false);

  // Refs (so audio callbacks never read stale state)
  const ctxRef = React.useRef<AudioContext | null>(null);
  const workletReady = React.useRef<boolean>(false);
  const nodesRef = React.useRef<Record<Role, RoleNodes | null>>({ host: null, guest: null });
  const tokensRef = React.useRef<Record<Role, number>>({ host: 0, guest: 0 });
  const levelsRef = React.useRef<Record<Role, number>>({ host: 0, guest: 0 });
  const micsRef = React.useRef<Record<Role, Mic | null>>({ host: null, guest: null });
  const trackingRef = React.useRef<boolean>(false);

  const setRoleStatus = (role: Role, s: RoleStatus) =>
    setStatus((prev) => ({ ...prev, [role]: s }));

  // Test signals
  const testSignals = React.useRef<Map<'host' | 'guest', TestSignal[]>>(new Map());
  React.useEffect(() => {
    testSignals.current.set('host', [{ hostLevel: 0.8, guestLevel: 0.0, duration: 5, startTime: 0 }]);
    testSignals.current.set('guest', [{ hostLevel: 0.0, guestLevel: 0.7, duration: 5, startTime: 0 }]);
  }, []);

  // Detection strategy
  const detectionStrategy = React.useMemo(() => createDetectionStrategy(settings), []);
  const detectSpeaker = React.useCallback(
    (h: number, g: number) => {
      const result = detectionStrategy.detect(
        [h, g] as [number, number],
        { start: settings.startToleranceSeconds, end: settings.endToleranceSeconds },
        0
      );
      setSpeakerState(result.state);
      return result;
    },
    [detectionStrategy]
  );
  const detectRef = React.useRef(detectSpeaker);
  React.useEffect(() => {
    detectRef.current = detectSpeaker;
  }, [detectSpeaker]);

  // ---------- Stop / start a single role ----------
  const stopRole = (role: Role, error?: string) => {
    tokensRef.current[role] += 1; // cancels any start still in progress
    const n = nodesRef.current[role];
    if (n) {
      n.node.port.onmessage = null;
      try { n.source.disconnect(); } catch {}
      try { n.node.disconnect(); } catch {}
      try { n.mute.disconnect(); } catch {}
      n.stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      nodesRef.current[role] = null;
    }
    levelsRef.current[role] = 0;
    if (role === 'host') setHostLevel(0);
    else setGuestLevel(0);
    detectRef.current(levelsRef.current.host, levelsRef.current.guest);
    setRoleStatus(role, error ? { state: 'error', error } : { state: 'idle' });
  };

  const startRole = async (role: Role, deviceId: string) => {
    stopRole(role);
    const token = tokensRef.current[role];
    setRoleStatus(role, { state: 'starting' });

    try {
      // One shared AudioContext
      let ctx = ctxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioContext();
        ctxRef.current = ctx;
        workletReady.current = false;
      }
      if (ctx.state === 'suspended') await ctx.resume();
      if (!workletReady.current) {
        await ctx.audioWorklet.addModule('/level-worklet.js');
        workletReady.current = true;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          channelCount: { ideal: 1 },
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
        },
      });

      // Role was stopped or changed while we were waiting
      if (tokensRef.current[role] !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'level-worklet', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: { sensitivity: settings.micSensitivity },
      });

      // Muted gain so the mic never plays through the speakers (no feedback)
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);

      node.port.onmessage = (e: MessageEvent) => {
        const level = typeof e.data === 'number' ? e.data : 0;
        levelsRef.current[role] = level;
        if (role === 'host') setHostLevel(level);
        else setGuestLevel(level);
        detectRef.current(levelsRef.current.host, levelsRef.current.guest);
      };

      // Device unplugged
      const track = stream.getAudioTracks()[0];
      if (track) track.onended = () => stopRole(role, 'Microphone was disconnected.');

      nodesRef.current[role] = { stream, source, node, mute };
      setRoleStatus(role, { state: 'active' });
      enumerateDevices(); // labels are available now
    } catch (err: any) {
      if (tokensRef.current[role] !== token) return;
      const msg =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Microphone permission denied. Please allow access in the browser prompt.'
          : err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError'
          ? 'This microphone was not found. Try Refresh.'
          : err?.message || 'Unknown error starting microphone';
      stopRole(role, msg);
    }
  };

  // ---------- Start / stop everything ----------
  const startTracking = async () => {
    if (!hostMic || !guestMic) return;
    if (hostMic.deviceId === guestMic.deviceId) return;
    trackingRef.current = true;
    setTracking(true);
    await Promise.all([startRole('host', hostMic.deviceId), startRole('guest', guestMic.deviceId)]);
  };

  const stopTracking = async () => {
    trackingRef.current = false;
    setTracking(false);
    ROLES.forEach((r) => stopRole(r));
    const ctx = ctxRef.current;
    ctxRef.current = null;
    workletReady.current = false;
    if (ctx && ctx.state !== 'closed') await ctx.close();
    setSpeakerState('silence');
  };

  // ---------- Device list ----------
  const enumerateDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const sorted = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'en-US'));
      setMicrophones(sorted);

      // If a running mic disappeared, stop only that role
      ROLES.forEach((role) => {
        const mic = micsRef.current[role];
        if (mic && nodesRef.current[role] && !sorted.some((m) => m.deviceId === mic.deviceId)) {
          stopRole(role, 'Microphone was unplugged.');
        }
      });
    } catch (err) {
      console.error('Error enumerating devices', err);
    }
  };

  // Ask permission once so the browser reveals device names, then list them
  const detectMicrophones = async () => {
    try {
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
      tmp.getTracks().forEach((t) => t.stop());
    } catch (err) {
      console.error('Microphone permission denied', err);
    }
    await enumerateDevices();
  };

  // List mics on mount + auto-refresh on plug / unplug
  React.useEffect(() => {
    enumerateDevices();
    const handler = () => { enumerateDevices(); };
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cleanup on unmount
  React.useEffect(() => {
    return () => {
      ROLES.forEach((r) => {
        const n = nodesRef.current[r];
        if (n) {
          n.node.port.onmessage = null;
          n.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
          try { n.source.disconnect(); n.node.disconnect(); n.mute.disconnect(); } catch {}
          nodesRef.current[r] = null;
        }
      });
      const ctx = ctxRef.current;
      ctxRef.current = null;
      if (ctx && ctx.state !== 'closed') ctx.close();
    };
  }, []);

  // ---------- Mic selection per role ----------
  const handleMicChange = (role: Role, deviceId: string) => {
    const mic = deviceId ? microphones.find((m) => m.deviceId === deviceId) || null : null;
    micsRef.current[role] = mic;
    if (role === 'host') setHostMic(mic);
    else setGuestMic(mic);

    if (!mic) {
      stopRole(role); // only this role stops
      return;
    }
    if (trackingRef.current) {
      startRole(role, mic.deviceId); // only this role restarts
    } else {
      setRoleStatus(role, { state: 'idle' });
    }
  };

  const sameMic = !!hostMic && !!guestMic && hostMic.deviceId === guestMic.deviceId;
  const canStart = !!hostMic && !!guestMic && !sameMic;
  const isBusy = status.host.state === 'starting' || status.guest.state === 'starting';

  // ---------- Test mode ----------
  React.useEffect(() => {
    let animationFrame: number | undefined;
    const startTime = Date.now();

    const updateLevels = () => {
      const elapsed = (Date.now() - startTime) / 1000;
      let hostL = 0;
      let guestL = 0;
      if (testMode === 'host' || testMode === 'guest') {
        const levels = getTestSignalLevels(elapsed, testSignals.current.get(testMode) || []);
        hostL = levels[0];
        guestL = levels[1];
      }
      setHostLevel(hostL);
      setGuestLevel(guestL);
      detectSpeaker(hostL, guestL);
      animationFrame = requestAnimationFrame(updateLevels);
    };

    if (testMode !== 'none') animationFrame = requestAnimationFrame(updateLevels);
    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [testMode, detectSpeaker]);

  const startTest = (mode: 'host' | 'guest') => {
    setTestMode(mode);
    setSpeakerState('silence');
    setHostLevel(0);
    setGuestLevel(0);
  };

  const stopTest = () => {
    setTestMode('none');
    setHostLevel(0);
    setGuestLevel(0);
    setSpeakerState('silence');
  };

  // ---------- UI helpers ----------
  const renderMicSelect = (role: Role) => {
    const label = role === 'host' ? 'Host mic:' : 'Guest mic:';
    const value = (role === 'host' ? hostMic : guestMic)?.deviceId || '';
    const otherId = (role === 'host' ? guestMic : hostMic)?.deviceId;
    const st = status[role];

    return (
      <div className="flex flex-col items-start gap-1">
        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          {label}
          <select
            value={value}
            onChange={(e) => handleMicChange(role, e.target.value)}
            className={selectCls}
          >
            <option value="" className={optionCls}>Select a microphone</option>
            {microphones.map((mic) => (
              <option
                key={mic.deviceId}
                value={mic.deviceId}
                disabled={mic.deviceId === otherId}
                className={optionCls}
              >
                {mic.label}
              </option>
            ))}
          </select>
        </label>
        <div className="text-xs">
          <span
            className={
              st.state === 'error'
                ? 'text-red-500'
                : st.state === 'active'
                ? 'text-green-600 dark:text-green-400'
                : 'text-zinc-600 dark:text-zinc-400'
            }
          >
            {st.state === 'idle' ? 'Idle' : st.state === 'starting' ? 'Starting…' : st.state === 'active' ? 'Active' : 'Error'}
          </span>
          {st.error && <span className="ml-2 text-red-500">{st.error}</span>}
        </div>
      </div>
    );
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl font-semibold tracking-tight dark:text-zinc-100">Voice Tracking System</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Speaker detection active - separate microphone per speaker
      </p>

      {/* Microphone list controls */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm text-zinc-700 dark:text-zinc-300">Available microphones: {microphones.length}</span>
        <button onClick={enumerateDevices} className={smallBtnCls}>Refresh</button>
        <button onClick={detectMicrophones} className={smallBtnCls}>Detect Mics</button>
      </div>

      {/* Host + Guest microphones */}
      <div className="flex flex-wrap justify-center gap-6 mb-2">
        {renderMicSelect('host')}
        {renderMicSelect('guest')}
      </div>
      {sameMic && (
        <div className="text-sm text-amber-600 dark:text-amber-400">
          Host and Guest must use different microphones.
        </div>
      )}

      {/* Start / Stop */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => (tracking ? stopTracking() : startTracking())}
          className={
            tracking
              ? 'rounded-md border border-red-500 px-4 py-2 text-sm text-red-600 dark:text-red-400 disabled:opacity-50'
              : 'rounded-md border border-green-500 px-4 py-2 text-sm text-green-600 dark:text-green-400 disabled:opacity-50'
          }
          disabled={tracking ? false : !canStart || isBusy}
        >
          {tracking ? 'Stop Tracking' : 'Start Tracking'}
        </button>
      </div>

      {/* Levels */}
      <div className="flex flex-col items-center gap-4 w-full max-w-md">
        <div className="flex gap-6">
          <div className="min-w-32">
            <div className="text-sm text-green-600 dark:text-green-400">Host</div>
            <div className="h-8 w-full bg-gray-200 dark:bg-zinc-700 rounded-lg overflow-hidden">
              <div
                className="h-full bg-green-500 rounded-lg transition-all duration-200 ease-out"
                style={{ width: `${Math.min(100, hostLevel * 100)}%` }}
                aria-label="Host level"
              ></div>
            </div>
            <div className="text-xs text-green-500">{(hostLevel * 100).toFixed(0)}%</div>
          </div>

          <div className="min-w-32">
            <div className="text-sm text-blue-600 dark:text-blue-400">Guest</div>
            <div className="h-8 w-full bg-gray-200 dark:bg-zinc-700 rounded-lg overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-lg transition-all duration-200 ease-out"
                style={{ width: `${Math.min(100, guestLevel * 100)}%` }}
                aria-label="Guest level"
              ></div>
            </div>
            <div className="text-xs text-blue-500">{(guestLevel * 100).toFixed(0)}%</div>
          </div>
        </div>

        <div className="text-sm text-zinc-700 dark:text-zinc-300">
          Current speaker: <span className="font-medium">{speakerState}</span>
        </div>
      </div>

      {/* Test mode */}
      <div className="flex gap-2 my-4">
        <button
          onClick={() => startTest('host')}
          className="rounded-md border border-green-500 px-4 py-2 text-sm text-green-600 dark:text-green-400 disabled:opacity-50"
          disabled={testMode === 'host'}
        >
          Test Mode: Host
        </button>
        <button
          onClick={() => startTest('guest')}
          className="rounded-md border border-blue-500 px-4 py-2 text-sm text-blue-600 dark:text-blue-400 disabled:opacity-50"
          disabled={testMode === 'guest'}
        >
          Test Mode: Guest
        </button>
        <button
          onClick={stopTest}
          className="rounded-md border border-gray-500 px-4 py-2 text-sm text-gray-600 dark:text-zinc-300 disabled:opacity-50"
          disabled={testMode === 'none'}
        >
          Stop Test
        </button>
      </div>
    </main>
  );
}