/**
 * Everything that feeds detection: microphones, a recorded test file and the test buttons.
 * Only one of them runs at a time: starting one stops the others and resets detection.
 */
import React from 'react';
import { createDetectionStrategy } from '@/audio/create-strategy';
import type { VoiceValues } from '@/audio/detection';
import {
  connectChannelLevels,
  connectMicLevel,
  connectMixedLevel,
  connectSideLevels,
  loadLevelWorklets,
  type ChannelLevelInput,
  type LevelInput,
} from '@/audio/level-input';
import { STRATEGY_FOR_LAYOUT, type SetupResult } from '@/audio/setup-check';
import { type TestSignal, getTestSignalLevels } from '@/audio/test-audio-engine';
import { useSetupCheck } from '@/audio/use-setup-check';
import { useVoiceSamples } from '@/audio/use-voice-samples';
import { useSessionStore } from '@/session/store';
import { saveSettings } from '@/settings/save-settings';
import { DEFAULT_SETTINGS } from '@/settings/settings';

export type Role = 'host' | 'guest';
/** A microphone selection: one per person, or one device that carries both */
export type Slot = Role | 'device';
/** Two microphones, one device with a channel per person, or one device with both voices mixed */
export type InputMode = 'two-mics' | 'one-device' | 'mixed';
// 'host' and 'guest' play 5 seconds. The '-hold' modes last until another test is chosen (session screen test row).
export type TestMode = 'none' | 'host' | 'guest' | 'host-hold' | 'guest-hold' | 'silence-hold';
export type Mic = { deviceId: string; label: string };
export type MicStatus = { state: 'idle' | 'starting' | 'active' | 'error'; error?: string };
export type FileState = {
  name: string | null;
  /** Connected to detection, also after the file has ended */
  active: boolean;
  playing: boolean;
  error: string | null;
};
export type NoiseState = { state: 'idle' | 'measuring' | 'done' | 'error'; floor?: number };

const SLOTS: Slot[] = ['host', 'guest', 'device'];
const IDLE: MicStatus = { state: 'idle' };
const NO_FILE: FileState = { name: null, active: false, playing: false, error: null };

const TEST_SIGNALS: Record<Exclude<TestMode, 'none'>, TestSignal[]> = {
  host: [{ hostLevel: 0.8, guestLevel: 0.0, duration: 5, startTime: 0 }],
  guest: [{ hostLevel: 0.0, guestLevel: 0.7, duration: 5, startTime: 0 }],
  'host-hold': [{ hostLevel: 0.8, guestLevel: 0.0, duration: Infinity, startTime: 0 }],
  'guest-hold': [{ hostLevel: 0.0, guestLevel: 0.7, duration: Infinity, startTime: 0 }],
  'silence-hold': [],
};

const MONO_DEVICE_ERROR = 'Bu cihaz tek kanal veriyor. Ses girişi olarak "Tek cihaz, tek kanal" seçin.';
const MONO_FILE_ERROR = 'Bu dosya tek kanallı. Kurulumda ses girişi olarak "Tek cihaz, tek kanal" seçin.';

/** Never let the browser process the audio: it distorts the level comparison */
const NO_PROCESSING = { echoCancellation: false, autoGainControl: false, noiseSuppression: false };

/** Joins an input to the recording: see connectRecording */
type RecordLink = { disconnect: () => void; setChannels?: (hostChannel: number, guestChannel: number) => void };
/** The setup check is never part of a recording */
const NO_RECORD: RecordLink = { disconnect: () => {} };
/** Everything the session recording hears: host on the left channel, guest on the right, or both mixed */
type RecordBus = {
  ctx: AudioContext;
  merger: ChannelMergerNode;
  dest: MediaStreamAudioDestinationNode;
  /** Always connected, silent: see getContext */
  keepAlive: ConstantSourceNode;
};

function rootMeanSquare(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
}

export function useAudioInput() {
  const voiceSamples = useVoiceSamples();
  const setupCheck = useSetupCheck();
  const host = voiceSamples.samples.host?.profile;
  const guest = voiceSamples.samples.guest?.profile;

  // Detection is rebuilt only when what it is built from changes, not on every saved setting
  const strategyName = useSessionStore((s) => s.settings.strategy);
  const ambientNoiseFloor = useSessionStore((s) => s.settings.ambientNoiseFloor);
  const bleedRatio = useSessionStore((s) => s.settings.bleedRatio);
  const voiceWindowSeconds = useSessionStore((s) => s.settings.voiceWindowSeconds);
  const voiceMinSpeechSeconds = useSessionStore((s) => s.settings.voiceMinSpeechSeconds);
  const voicePitchDifference = useSessionStore((s) => s.settings.voicePitchDifference);
  const strategy = React.useMemo(
    () =>
      createDetectionStrategy(
        {
          strategy: strategyName,
          ambientNoiseFloor,
          bleedRatio,
          voiceWindowSeconds,
          voiceMinSpeechSeconds,
          voicePitchDifference,
        },
        host && guest ? { host, guest } : null
      ),
    [strategyName, ambientNoiseFloor, bleedRatio, voiceWindowSeconds, voiceMinSpeechSeconds, voicePitchDifference, host, guest]
  );
  const strategyRef = React.useRef(strategy);
  React.useEffect(() => {
    strategyRef.current = strategy;
    // The screen shows the stopwatch as late as the strategy answers, so it never has to go back
    useSessionStore.getState().setDetectionWindow((strategy?.windowSeconds ?? 0) * 1000);
  }, [strategy]);

  const [channelInputMode, setInputModeState] = React.useState<Exclude<InputMode, 'mixed'>>('two-mics');
  // The voice strategy is for sound where both voices are mixed, the channel strategy for the others
  const inputMode: InputMode = strategyName === 'voice' ? 'mixed' : channelInputMode;
  const [inputModeError, setInputModeError] = React.useState(false);
  const [microphones, setMicrophones] = React.useState<Mic[]>([]);
  const [selected, setSelected] = React.useState<Record<Slot, Mic | null>>({ host: null, guest: null, device: null });
  const [status, setStatus] = React.useState<Record<Slot, MicStatus>>({ host: IDLE, guest: IDLE, device: IDLE });
  const [swapped, setSwapped] = React.useState(false);
  const [tracking, setTracking] = React.useState(false);
  const [testMode, setTestModeState] = React.useState<TestMode>('none');
  const [file, setFile] = React.useState<FileState>(NO_FILE);
  const [noise, setNoise] = React.useState<NoiseState>({ state: 'idle' });
  /** A test file the setup check listens to instead of the chosen device */
  const [checkFile, setCheckFile] = React.useState<{ name: string; buffer: AudioBuffer } | null>(null);

  // Refs, so audio callbacks never read stale state
  const ctxRef = React.useRef<AudioContext | null>(null);
  const micInputs = React.useRef<Record<Slot, { stream: MediaStream; input: LevelInput; record: RecordLink } | null>>({
    host: null,
    guest: null,
    device: null,
  });
  const tokens = React.useRef<Record<Slot | 'file', number>>({ host: 0, guest: 0, device: 0, file: 0 });
  const selectedRef = React.useRef(selected);
  const swappedRef = React.useRef(false);
  const trackingRef = React.useRef(false);
  const testModeRef = React.useRef<TestMode>('none');
  const levelsRef = React.useRef<Record<Role, number>>({ host: 0, guest: 0 });
  const fileBufferRef = React.useRef<AudioBuffer | null>(null);
  const fileRef = React.useRef<{ source: AudioBufferSourceNode; input: LevelInput; record: RecordLink } | null>(null);
  const recordBusRef = React.useRef<RecordBus | null>(null);
  const noiseRef = React.useRef<{ host: number[]; guest: number[]; timer: number } | null>(null);
  const savingInputModeRef = React.useRef(false);

  // ---------- Levels and detection ----------
  const publish = React.useCallback((hostLevel: number, guestLevel: number, voice?: VoiceValues, seconds?: number) => {
    levelsRef.current = { host: hostLevel, guest: guestLevel };
    noiseRef.current?.host.push(hostLevel);
    noiseRef.current?.guest.push(guestLevel);

    const { settings, setLevels, setDetection } = useSessionStore.getState();
    setLevels(hostLevel, guestLevel);
    // Without a strategy (a voice sample is missing) nobody is ever speaking
    if (!strategyRef.current) return setDetection('silence', 0, 'none', performance.now());
    const result = strategyRef.current.detect(
      { levels: [hostLevel, guestLevel], voice, seconds },
      {
        start: settings.startToleranceSeconds,
        end: settings.endToleranceSeconds,
        maxGap: settings.maxSpeechGapSeconds,
      },
      performance.now() / 1000
    );
    setDetection(result.state, result.stateStartTime * 1000, result.audible, result.time * 1000);
  }, []);

  /** No input any more: start again from silence */
  const resetDetection = () => {
    strategyRef.current?.reset();
    levelsRef.current = { host: 0, guest: 0 };
    const { setLevels, setDetection } = useSessionStore.getState();
    setLevels(0, 0);
    setDetection('silence', 0, 'none', performance.now());
  };

  const getContext = async (): Promise<AudioContext> => {
    let ctx = ctxRef.current;
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext();
      ctxRef.current = ctx;
    }
    if (recordBusRef.current?.ctx !== ctx) {
      // Created right away, before any await, so every input of this context can join it
      const merger = ctx.createChannelMerger(2);
      const dest = ctx.createMediaStreamDestination();
      merger.connect(dest);
      // The browser produces no recording data while nothing is connected to the bus: with test
      // buttons only, or after a test file ends, the recording would stop and come out shorter than
      // the session. A source that always plays silence keeps it running for the whole session.
      const keepAlive = ctx.createConstantSource();
      keepAlive.offset.value = 0;
      keepAlive.connect(merger, 0, 0);
      keepAlive.connect(merger, 0, 1);
      keepAlive.start();
      recordBusRef.current = { ctx, merger, dest, keepAlive };
    }
    if (ctx.state === 'suspended') await ctx.resume();
    await loadLevelWorklets(ctx);
    return ctx;
  };

  // ---------- Recording ----------
  /**
   * Joins an input to the recording bus, so the session recording hears it.
   * A person's own mic goes to their channel. A two-channel source is split, so host and guest
   * keep their own channels. Mixed sound goes to both channels, so it is heard on both sides.
   * Nothing here changes what detection hears.
   */
  const connectRecording = (
    source: AudioNode,
    layout: Role | 'mixed' | { hostChannel: number; guestChannel: number }
  ): RecordLink => {
    const bus = recordBusRef.current!;
    if (typeof layout === 'string') {
      if (layout !== 'guest') source.connect(bus.merger, 0, 0);
      if (layout !== 'host') source.connect(bus.merger, 0, 1);
      return {
        disconnect: () => {
          try {
            source.disconnect(bus.merger);
          } catch {
            // already disconnected together with the level input
          }
        },
      };
    }

    const splitter = bus.ctx.createChannelSplitter(2);
    const route = (hostChannel: number, guestChannel: number) => {
      splitter.disconnect();
      splitter.connect(bus.merger, hostChannel, 0);
      splitter.connect(bus.merger, guestChannel, 1);
    };
    source.connect(splitter);
    route(layout.hostChannel, layout.guestChannel);
    return {
      setChannels: route,
      disconnect: () => {
        splitter.disconnect();
        try {
          source.disconnect(splitter);
        } catch {
          // already disconnected together with the level input
        }
      },
    };
  };

  /** Joins a source with both voices in it to detection, the voice sample being taken and the recording */
  const connectMixed = (ctx: AudioContext, source: AudioNode) => {
    const { settings } = useSessionStore.getState();
    const input = connectMixedLevel(ctx, source, settings.micSensitivity, settings, (measurement, blockSeconds) => {
      voiceSamples.add(measurement, blockSeconds);
      publish(...measurement.levels, measurement.voice, measurement.seconds);
    });
    return { input, record: connectRecording(source, 'mixed') };
  };

  /** Joins a source to the setup check only. Detection does not hear it. */
  const connectCheck = (ctx: AudioContext, source: AudioNode) => {
    const { micSensitivity } = useSessionStore.getState().settings;
    const input = connectSideLevels(ctx, source, micSensitivity, (sides, blockSeconds) => {
      const result = setupCheck.add(sides, blockSeconds);
      if (!result) return;
      stopAll();
      applyCheck(result);
    });
    return { input, record: NO_RECORD };
  };

  /** The stream the session recording records. Inputs that start or stop later join or leave it. */
  const getRecordingStream = async (): Promise<MediaStream> => {
    await getContext();
    return recordBusRef.current!.dest.stream;
  };

  // ---------- Microphones ----------
  const setSlotStatus = (slot: Slot, s: MicStatus) => setStatus((prev) => ({ ...prev, [slot]: s }));

  const cancelNoiseMeasurement = () => {
    if (!noiseRef.current) return;
    window.clearTimeout(noiseRef.current.timer);
    noiseRef.current = null;
    setNoise({ state: 'idle' });
  };

  /** Closes one microphone. Does nothing to detection, see stopMic. */
  const closeMic = (slot: Slot) => {
    tokens.current[slot] += 1; // cancels any start still in progress
    const open = micInputs.current[slot];
    if (!open) return;
    open.record.disconnect();
    open.input.disconnect();
    open.stream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    micInputs.current[slot] = null;
  };

  const stopMic = (slot: Slot, error?: string) => {
    const wasOpen = micInputs.current[slot] !== null;
    closeMic(slot);
    setSlotStatus(slot, error ? { state: 'error', error } : IDLE);
    if (!wasOpen) return;

    cancelNoiseMeasurement();
    voiceSamples.cancel();
    // With no microphone left, no more levels come, so the stop wait would never end the speech
    if (SLOTS.every((s) => !micInputs.current[s])) return resetDetection();
    const levels = levelsRef.current;
    publish(slot === 'host' ? 0 : levels.host, slot === 'guest' ? 0 : levels.guest);
  };

  /** The single device failed, so nothing is being tracked */
  const failDevice = (error: string) => {
    stopMic('device', error);
    setupCheck.cancel();
    trackingRef.current = false;
    setTracking(false);
  };

  /** @param forCheck Open it for the setup check instead of for detection */
  const openMic = async (slot: Slot, deviceId: string, forCheck = false) => {
    stopMic(slot);
    const token = tokens.current[slot];
    setSlotStatus(slot, { state: 'starting' });
    const fail = (message: string) => (slot === 'device' ? failDevice(message) : stopMic(slot, message));

    try {
      const ctx = await getContext();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          channelCount: { ideal: slot === 'device' ? 2 : 1 },
          ...NO_PROCESSING,
        },
      });
      const stopStream = () => stream.getTracks().forEach((t) => t.stop());

      // Stopped or changed while we were waiting
      if (tokens.current[slot] !== token) return stopStream();

      const track = stream.getAudioTracks()[0];
      // The browser can silently give fewer channels than asked for
      const channelCount = track?.getSettings().channelCount;
      if (forCheck && channelCount === 1) {
        stopStream();
        setSlotStatus(slot, IDLE);
        return finishOneChannelCheck();
      }
      if (!forCheck && inputMode === 'one-device' && (channelCount ?? 1) < 2) {
        stopStream();
        return fail(MONO_DEVICE_ERROR);
      }

      const source = ctx.createMediaStreamSource(stream);
      const sensitivity = useSessionStore.getState().settings.micSensitivity;
      const connect = () => {
        if (forCheck) return connectCheck(ctx, source);
        if (inputMode === 'mixed') return connectMixed(ctx, source);
        if (slot === 'device') {
          const channels = { hostChannel: swappedRef.current ? 1 : 0, guestChannel: swappedRef.current ? 0 : 1 };
          return {
            input: connectChannelLevels(ctx, source, { sensitivity, ...channels }, publish),
            record: connectRecording(source, channels),
          };
        }
        const input = connectMicLevel(ctx, source, sensitivity, (level) => {
          const levels = levelsRef.current;
          publish(slot === 'host' ? level : levels.host, slot === 'guest' ? level : levels.guest);
        });
        return { input, record: connectRecording(source, slot) };
      };
      const { input, record } = connect();

      // Device unplugged
      if (track) track.onended = () => fail('Mikrofon bağlantısı kesildi.');

      micInputs.current[slot] = { stream, input, record };
      setSlotStatus(slot, { state: 'active' });
      if (forCheck) setupCheck.listenTo('host');
      enumerateDevices(); // labels are available now
    } catch (err) {
      if (tokens.current[slot] !== token) return;
      console.error('Could not start the microphone', err);
      const { name } = err as DOMException;
      fail(
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Mikrofon izni verilmedi. Tarayıcının sorduğu izni onaylayın.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
          ? 'Mikrofon bulunamadı. "Yenile"ye basın.'
          : 'Mikrofon başlatılamadı.'
      );
    }
  };

  // ---------- Recorded test file ----------
  const closeFile = () => {
    tokens.current.file += 1;
    const open = fileRef.current;
    if (open) {
      open.source.onended = null;
      open.source.stop();
      open.record.disconnect();
      open.input.disconnect();
      fileRef.current = null;
    }
    setFile((f) => ({ ...f, active: false, playing: false }));
  };

  /** Stops every input and goes back to silence */
  const stopAll = () => {
    cancelNoiseMeasurement();
    voiceSamples.cancel();
    setupCheck.cancel();
    SLOTS.forEach((slot) => {
      closeMic(slot);
      setSlotStatus(slot, IDLE);
    });
    trackingRef.current = false;
    setTracking(false);
    closeFile();
    testModeRef.current = 'none';
    setTestModeState('none');
    resetDetection();
  };

  /** Plays the loaded file from the start, through the same processing as a live device. */
  const playFile = async () => {
    const buffer = fileBufferRef.current;
    if (!buffer) return;
    stopAll();
    const token = tokens.current.file;
    const ctx = await getContext();
    if (tokens.current.file !== token) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const connect = () => {
      if (inputMode === 'mixed') return connectMixed(ctx, source);
      const sensitivity = useSessionStore.getState().settings.micSensitivity;
      const channels = { hostChannel: 0, guestChannel: 1 };
      return {
        input: connectChannelLevels(ctx, source, { sensitivity, ...channels }, publish),
        record: connectRecording(source, channels),
      };
    };
    const { input, record } = connect();
    source.connect(ctx.destination); // audible, so the tester can follow
    source.onended = () => setFile((f) => ({ ...f, playing: false }));
    source.start();

    fileRef.current = { source, input, record };
    setFile((f) => ({ ...f, active: true, playing: true, error: null }));
  };

  const pickFile = async (picked: File) => {
    stopAll();
    const token = tokens.current.file;
    fileBufferRef.current = null;
    setFile({ name: picked.name, active: false, playing: false, error: null });

    let buffer: AudioBuffer;
    try {
      const ctx = await getContext();
      buffer = await ctx.decodeAudioData(await picked.arrayBuffer());
    } catch (err) {
      console.error('Could not read the audio file', err);
      if (tokens.current.file === token) setFile((f) => ({ ...f, error: 'Ses dosyası okunamadı.' }));
      return;
    }
    if (tokens.current.file !== token) return;
    if (inputMode !== 'mixed' && buffer.numberOfChannels < 2) {
      setFile((f) => ({ ...f, error: MONO_FILE_ERROR }));
      return;
    }
    fileBufferRef.current = buffer;
    await playFile();
  };

  // ---------- Test buttons ----------
  const startTest = (mode: Exclude<TestMode, 'none'>) => {
    // Switching between test buttons keeps the state, so the tolerances apply like with real audio
    if (trackingRef.current || fileRef.current) stopAll();
    testModeRef.current = mode;
    setTestModeState(mode);
  };

  const stopTest = () => stopAll();

  React.useEffect(() => {
    if (testMode === 'none') return;
    let frame = 0;
    const startTime = performance.now();
    const update = () => {
      if (testModeRef.current !== testMode) return; // already stopped or replaced
      const elapsed = (performance.now() - startTime) / 1000;
      publish(...getTestSignalLevels(elapsed, TEST_SIGNALS[testMode]));
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [testMode, publish]);

  // ---------- Start / stop the microphones ----------
  const startTracking = async () => {
    const { host, guest, device } = selectedRef.current;
    if (inputMode === 'two-mics' ? !host || !guest || host.deviceId === guest.deviceId : !device) return;
    stopAll();
    trackingRef.current = true;
    setTracking(true);
    if (inputMode === 'two-mics') await Promise.all([openMic('host', host!.deviceId), openMic('guest', guest!.deviceId)]);
    else await openMic('device', device!.deviceId);
  };

  const selectMic = (slot: Slot, deviceId: string) => {
    const mic = deviceId ? microphones.find((m) => m.deviceId === deviceId) ?? null : null;
    selectedRef.current = { ...selectedRef.current, [slot]: mic };
    setSelected(selectedRef.current);
    if (slot === 'device') {
      // The check was about the other device, and so were the sides it set
      if (setupCheck.check.result?.layout === 'separate' && !checkFile) setSides(false);
      setupCheck.reset();
    }

    // Only this one restarts or stops. While not tracking, it can be open for the setup check.
    if (mic && trackingRef.current) openMic(slot, mic.deviceId);
    else stopMic(slot);
  };

  /** The kind of input decides the strategy, so choosing one also saves the strategy setting. */
  const setInputMode = async (mode: InputMode) => {
    if (savingInputModeRef.current) return; // one at a time, so the page and the file cannot end up different
    const { settings, setSettings } = useSessionStore.getState();
    const strategy = mode === 'mixed' ? 'voice' : 'channel';
    let saved = settings;
    if (settings.strategy !== strategy) {
      savingInputModeRef.current = true;
      try {
        saved = await saveSettings({ strategy });
      } catch (err) {
        console.error('Could not save the input choice', err);
        return setInputModeError(true);
      } finally {
        savingInputModeRef.current = false;
      }
    }
    setInputModeError(false);
    stopAll();
    if (mode !== 'mixed') setInputModeState(mode);
    setSettings(saved);
  };

  // Another strategy listens to another kind of input, so whatever is running stops and the file is forgotten
  React.useEffect(
    () =>
      useSessionStore.subscribe((now, before) => {
        if (now.settings.strategy === before.settings.strategy) return;
        stopAll();
        fileBufferRef.current = null;
        setFile(NO_FILE);
        setInputModeError(false);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ---------- Voice samples ----------
  /** Takes a person's voice sample from the chosen device. Starts listening if needed. */
  const recordSample = async (role: Role) => {
    if (!micInputs.current.device) await startTracking();
    // Not open: it failed (its status says why) or was stopped meanwhile
    if (micInputs.current.device) voiceSamples.begin(role, 'mic', selectedRef.current.device!.label);
  };

  const takeSampleFromFile = (role: Role, picked: File) => voiceSamples.takeFromFile(role, picked, getContext);

  // ---------- Setup check ----------
  /** Uses the answer: chooses the input, and with it the strategy. An unclear answer leaves the choice to the user. */
  const applyCheck = (result: SetupResult) => {
    const strategy = STRATEGY_FOR_LAYOUT[result.layout];
    if (!strategy) return;
    // Only for a device: in a test file the host is always on the left
    if (result.layout === 'separate' && !checkFile) setSides(result.swapped);
    setInputMode(strategy === 'voice' ? 'mixed' : 'one-device');
  };

  /** One channel can only carry both voices mixed, so nobody has to talk */
  const finishOneChannelCheck = () => {
    const result = setupCheck.finish(1);
    if (result) applyCheck(result);
  };

  /** Opens the chosen device, or plays the test file, and listens to the host. The guest's turn is started by hand. */
  const startCheck = async () => {
    stopAll();
    setInputModeError(false);
    setupCheck.start();
    if (!checkFile) return openMic('device', selectedRef.current.device!.deviceId, true);
    if (checkFile.buffer.numberOfChannels === 1) return finishOneChannelCheck();

    const token = tokens.current.file;
    const ctx = await getContext();
    if (tokens.current.file !== token) return;
    const source = ctx.createBufferSource();
    source.buffer = checkFile.buffer;
    fileRef.current = { source, ...connectCheck(ctx, source) };
    source.connect(ctx.destination); // audible, so the tester hears when the guest talks
    source.onended = () => {
      stopAll();
      setupCheck.reset('Dosya bitti, yeterli konuşma duyulmadı.');
    };
    source.start();
    setupCheck.listenTo('host');
  };

  const cancelCheck = () => {
    if (setupCheck.isRunning()) stopAll();
  };

  /** Chooses a test file for the setup check, or the device again with null */
  const pickCheckFile = async (picked: File | null) => {
    cancelCheck();
    closeFile(); // also drops a file that is still being read
    setupCheck.reset();
    setCheckFile(null);
    if (!picked) return;
    const token = tokens.current.file;
    try {
      const ctx = await getContext();
      const buffer = await ctx.decodeAudioData(await picked.arrayBuffer());
      if (tokens.current.file === token) setCheckFile({ name: picked.name, buffer });
    } catch (err) {
      console.error('Could not read the audio file', err);
      if (tokens.current.file === token) setupCheck.reset('Ses dosyası okunamadı.');
    }
  };

  /** @param hostOnRight Whether the host is on the right channel of the device */
  const setSides = (hostOnRight: boolean) => {
    swappedRef.current = hostOnRight;
    setSwapped(hostOnRight);
    const open = micInputs.current.device;
    if (open && inputMode === 'one-device') {
      (open.input as ChannelLevelInput).setChannels(hostOnRight ? 1 : 0, hostOnRight ? 0 : 1);
      open.record.setChannels?.(hostOnRight ? 1 : 0, hostOnRight ? 0 : 1);
    }
  };

  // ---------- Device list ----------
  const enumerateDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const sorted = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Mikrofon ${i + 1}` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
      setMicrophones(sorted);

      // If a running mic disappeared, stop only that one
      SLOTS.forEach((slot) => {
        const mic = selectedRef.current[slot];
        if (mic && micInputs.current[slot] && !sorted.some((m) => m.deviceId === mic.deviceId)) {
          if (slot === 'device') failDevice('Mikrofon çıkarıldı.');
          else stopMic(slot, 'Mikrofon çıkarıldı.');
        }
      });
    } catch (err) {
      console.error('Error enumerating devices', err);
    }
  };

  // Ask permission once so the browser reveals device names, then list them
  const detectMicrophones = async () => {
    try {
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: NO_PROCESSING });
      tmp.getTracks().forEach((t) => t.stop());
    } catch (err) {
      console.error('Microphone permission denied', err);
    }
    await enumerateDevices();
  };

  // ---------- Room noise ----------
  const finishNoiseMeasurement = async () => {
    const samples = noiseRef.current;
    noiseRef.current = null;
    if (!samples) return;
    const { settings, setSettings } = useSessionStore.getState();
    if (samples.host.length === 0) return setNoise({ state: 'error' });

    const level = Math.max(rootMeanSquare(samples.host), rootMeanSquare(samples.guest));
    // Never below the default, so a dead silent measurement cannot make every rustle count as speech
    const floor = Math.min(1, Math.max(DEFAULT_SETTINGS.ambientNoiseFloor, level * settings.noiseFloorMultiplier));
    try {
      setSettings(await saveSettings({ ambientNoiseFloor: floor }));
      setNoise({ state: 'done', floor });
    } catch (err) {
      console.error('Could not save the noise floor', err);
      setNoise({ state: 'error' });
    }
  };

  const measureNoise = () => {
    cancelNoiseMeasurement();
    const seconds = useSessionStore.getState().settings.noiseMeasureSeconds;
    noiseRef.current = { host: [], guest: [], timer: window.setTimeout(finishNoiseMeasurement, seconds * 1000) };
    setNoise({ state: 'measuring' });
  };

  // Load settings.json through the server route
  React.useEffect(() => {
    fetch('/api/settings')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => useSessionStore.getState().setSettings(data))
      .catch((err) => console.error('Could not load settings, using defaults.', err));
  }, []);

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
    const mics = micInputs.current;
    return () => {
      SLOTS.forEach((slot) => {
        const open = mics[slot];
        if (!open) return;
        open.record.disconnect();
        open.input.disconnect();
        open.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
        mics[slot] = null;
      });
      const ctx = ctxRef.current;
      ctxRef.current = null;
      recordBusRef.current = null;
      if (ctx && ctx.state !== 'closed') ctx.close();
    };
  }, []);

  const micsReady =
    inputMode === 'two-mics'
      ? status.host.state === 'active' && status.guest.state === 'active'
      : status.device.state === 'active';
  const sameMic = !!selected.host && !!selected.guest && selected.host.deviceId === selected.guest.deviceId;

  return {
    inputMode,
    setInputMode,
    inputModeError,
    microphones,
    selected,
    selectMic,
    status,
    swapped,
    swapChannels: () => setSides(!swappedRef.current),
    enumerateDevices,
    detectMicrophones,
    tracking,
    startTracking,
    stopTracking: stopAll,
    canStart: inputMode === 'two-mics' ? !!selected.host && !!selected.guest && !sameMic : !!selected.device,
    isBusy: SLOTS.some((slot) => status[slot].state === 'starting'),
    sameMic: inputMode === 'two-mics' && sameMic,
    testMode,
    startTest,
    stopTest,
    file,
    pickFile,
    playFile,
    stopFile: stopAll,
    noise,
    measureNoise,
    getRecordingStream,
    canMeasureNoise: tracking && micsReady && noise.state !== 'measuring' && !voiceSamples.progress,
    samples: voiceSamples.samples,
    sampleProgress: voiceSamples.progress,
    sampleError: voiceSamples.error,
    recordSample,
    takeSampleFromFile,
    cancelSample: voiceSamples.cancel,
    check: setupCheck.check,
    checkFileName: checkFile?.name ?? null,
    startCheck,
    checkGuest: () => setupCheck.listenTo('guest'),
    cancelCheck,
    pickCheckFile,
  };
}
