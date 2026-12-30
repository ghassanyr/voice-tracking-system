/**
 * Connects an audio source (a microphone or a decoded file) to a level worklet.
 * Microphones and test files go through the same worklets, so a file exercises the real path.
 */
import type { Measurement } from '@/audio/detection';
import type { SideLevels } from '@/audio/setup-check';
import { measureVoice, type PitchSettings } from '@/audio/voice-values';

export interface LevelInput {
  disconnect: () => void;
}

export interface ChannelLevelInput extends LevelInput {
  /** Which input channel is the host's and which is the guest's */
  setChannels: (hostChannel: number, guestChannel: number) => void;
}

/**
 * Samples per measured block, the same in every worklet: about 43 ms at 48 kHz.
 * Not a setting: pitchy and Meyda need a power of 2.
 */
const BLOCK_SIZE = 2048;
/**
 * The worklets multiply the loudness by 5 and cut it off at 1. With this sensitivity the level is the
 * plain loudness (RMS), which never gets above 1, so nothing is cut off.
 */
const PLAIN_SENSITIVITY = 1 / 5;

const loaded = new WeakMap<BaseAudioContext, Promise<unknown>>();

export async function loadLevelWorklets(ctx: BaseAudioContext): Promise<void> {
  let loading = loaded.get(ctx);
  if (!loading) {
    loading = Promise.all([
      ctx.audioWorklet.addModule('/level-worklet.js'),
      ctx.audioWorklet.addModule('/channel-level-worklet.js'),
      ctx.audioWorklet.addModule('/mixed-level-worklet.js'),
    ]);
    loaded.set(ctx, loading);
    loading.catch(() => loaded.delete(ctx)); // a failed load can be tried again
  }
  await loading;
}

function wire(ctx: BaseAudioContext, source: AudioNode, node: AudioWorkletNode): LevelInput {
  // Muted gain: the node has to reach the output to be processed, but must not be heard
  const mute = ctx.createGain();
  mute.gain.value = 0;
  // A silent signal keeps levels coming after a file ends, so the stop wait still runs
  const silence = ctx.createConstantSource();
  silence.offset.value = 0;

  source.connect(node);
  silence.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  silence.start();

  return {
    disconnect: () => {
      node.port.onmessage = null;
      silence.stop();
      silence.disconnect();
      source.disconnect();
      node.disconnect();
      mute.disconnect();
    },
  };
}

/** One microphone that belongs to one person. */
export function connectMicLevel(
  ctx: AudioContext,
  source: AudioNode,
  sensitivity: number,
  onLevel: (level: number) => void
): LevelInput {
  const node = new AudioWorkletNode(ctx, 'level-worklet', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: { sensitivity },
  });
  node.port.onmessage = (e: MessageEvent<number>) => onLevel(e.data);
  return wire(ctx, source, node);
}

/** One source with host and guest on separate channels. */
export function connectChannelLevels(
  ctx: AudioContext,
  source: AudioNode,
  options: { sensitivity: number; hostChannel: number; guestChannel: number },
  onLevels: (hostLevel: number, guestLevel: number) => void
): ChannelLevelInput {
  const node = new AudioWorkletNode(ctx, 'channel-level-worklet', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'discrete', // never mix the two channels into each other
    processorOptions: options,
  });
  node.port.onmessage = (e: MessageEvent<[number, number]>) => onLevels(e.data[0], e.data[1]);
  return {
    ...wire(ctx, source, node),
    setChannels: (hostChannel, guestChannel) => node.port.postMessage({ hostChannel, guestChannel }),
  };
}

/**
 * Both channels of one source as they arrive, for the setup check: left and right, never swapped.
 * Same scale as the other levels, but loud speech can go above 1, because a level that is cut off
 * would hide how much louder one side is.
 */
export function connectSideLevels(
  ctx: AudioContext,
  source: AudioNode,
  sensitivity: number,
  onBlock: (sides: SideLevels, blockSeconds: number) => void
): LevelInput {
  const scale = sensitivity / PLAIN_SENSITIVITY;
  return connectChannelLevels(
    ctx,
    source,
    { sensitivity: PLAIN_SENSITIVITY, hostChannel: 0, guestChannel: 1 },
    (left, right) => onBlock([left * scale, right * scale], BLOCK_SIZE / ctx.sampleRate)
  );
}

/** One source with both voices on the same channel. More channels are mixed into one. */
export function connectMixedLevel(
  ctx: BaseAudioContext,
  source: AudioNode,
  sensitivity: number,
  pitch: PitchSettings,
  onMeasurement: (measurement: Measurement, blockSeconds: number) => void
): LevelInput {
  const node = new AudioWorkletNode(ctx, 'mixed-level-worklet', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers', // two channels become their average
    processorOptions: { sensitivity, blockSize: BLOCK_SIZE },
  });
  node.port.onmessage = (e: MessageEvent<{ level: number; samples: Float32Array }>) => {
    const { level, samples } = e.data;
    const seconds = samples.length / ctx.sampleRate;
    const measurement: Measurement = {
      levels: [level, level],
      voice: measureVoice(samples, ctx.sampleRate, pitch),
      seconds,
    };
    onMeasurement(measurement, seconds);
  };
  return wire(ctx, source, node);
}

/**
 * Measures a decoded file at once, without playing it, through the same worklet as a live device.
 * Ends at the end of the file, or as soon as onMeasurement returns false.
 */
export async function measureMixedFile(
  buffer: AudioBuffer,
  sensitivity: number,
  pitch: PitchSettings,
  onMeasurement: (measurement: Measurement, blockSeconds: number) => boolean
): Promise<void> {
  let blocksLeft = Math.floor(buffer.length / BLOCK_SIZE);
  if (blocksLeft === 0) return;

  const ctx = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
  await loadLevelWorklets(ctx);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  await new Promise<void>((resolve, reject) => {
    // The blocks can still be on their way when the rendering is done, so they are counted
    const input = connectMixedLevel(ctx, source, sensitivity, pitch, (measurement, blockSeconds) => {
      blocksLeft -= 1;
      if (onMeasurement(measurement, blockSeconds) && blocksLeft > 0) return;
      input.disconnect();
      resolve();
    });
    source.start();
    ctx.startRendering().catch(reject);
  });
}
