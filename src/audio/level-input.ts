/**
 * Connects an audio source (a microphone or a decoded file) to a level worklet.
 * Microphones and test files go through the same worklets, so a file exercises the real path.
 */

export interface LevelInput {
  disconnect: () => void;
}

export interface ChannelLevelInput extends LevelInput {
  /** Which input channel is the host's and which is the guest's */
  setChannels: (hostChannel: number, guestChannel: number) => void;
}

const loaded = new WeakMap<AudioContext, Promise<unknown>>();

export async function loadLevelWorklets(ctx: AudioContext): Promise<void> {
  let loading = loaded.get(ctx);
  if (!loading) {
    loading = Promise.all([
      ctx.audioWorklet.addModule('/level-worklet.js'),
      ctx.audioWorklet.addModule('/channel-level-worklet.js'),
    ]);
    loaded.set(ctx, loading);
    loading.catch(() => loaded.delete(ctx)); // a failed load can be tried again
  }
  await loading;
}

function wire(ctx: AudioContext, source: AudioNode, node: AudioWorkletNode): LevelInput {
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
