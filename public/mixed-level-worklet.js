/**
 * One channel with both voices in it. Posts its loudness (0..1) and the sound itself, in blocks of
 * the size set in src/audio/level-input.ts. The sound stays in this browser tab:
 * src/audio/voice-values.ts turns each block into the values that tell two voices apart.
 */

class MixedLevelProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.sensitivity = options.processorOptions.sensitivity;
    this.blockSize = options.processorOptions.blockSize;
    this.block = new Float32Array(this.blockSize);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.block[this.filled++] = channel[i];
      if (this.filled === this.blockSize) this.send();
    }
    return true;
  }

  send() {
    const samples = this.block;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const level = Math.min(1, Math.sqrt(sum / samples.length) * this.sensitivity * 5);
    // Handed over instead of copied, so the next block needs a new array
    this.port.postMessage({ level, samples }, [samples.buffer]);
    this.block = new Float32Array(this.blockSize);
    this.filled = 0;
  }
}

registerProcessor('mixed-level-worklet', MixedLevelProcessor);
