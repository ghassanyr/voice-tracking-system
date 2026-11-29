// Put this file in: public/level-worklet.js
// Measures the loudness (0..1) of ONE microphone and posts it ~every 40ms.
class LevelProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.sensitivity = options?.processorOptions?.sensitivity ?? 1;
    this.sum = 0;
    this.count = 0;
    this.port.onmessage = (e) => {
      if (typeof e.data?.sensitivity === 'number') this.sensitivity = e.data.sensitivity;
    };
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) this.sum += channel[i] * channel[i];
      this.count += channel.length;
    }
    // ~40ms at 48kHz
    if (this.count >= 2048) {
      const rms = Math.sqrt(this.sum / this.count);
      const level = Math.min(1, rms * this.sensitivity * 5);
      this.port.postMessage(level);
      this.sum = 0;
      this.count = 0;
    }
    return true;
  }
}

registerProcessor('level-worklet', LevelProcessor);