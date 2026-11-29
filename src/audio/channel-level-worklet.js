/**
 * AudioWorklet processor that measures per-channel RMS level.
 * Sends compact level updates to the main thread via port.postMessage().
 * 
 * Configuration options (passed via registerProcessor options):
 * - ambientNoiseFloor: number (0 to 1, typically 0.01)
 * - micSensitivity: number (typical 1.0)
 */
class ChannelLevelProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.ambientNoiseFloor = options.ambientNoiseFloor || 0.01;
    this.micSensitivity = options.micSensitivity || 1.0;
    this.channelLevels = [];
  }

  process(inputs, outputs, parameters) {
    // inputs[0] is the audio input buffer
    const input = inputs[0];
    if (!input || input.length === 0) {
      this.channelLevels = [];
      this.port.postMessage({ levels: this.channelLevels });
      return true;
    }

    const numChannels = input.length;
    const numFrames = input[0].length;
    this.channelLevels = new Array(numChannels).fill(0);

    for (let ch = 0; ch < numChannels; ch++) {
      const channel = input[ch];
      if (!channel || channel.length !== numFrames) {
        this.channelLevels[ch] = 0;
        continue;
      }

      let sum = 0;
      for (let i = 0; i < numFrames; i++) {
        const sample = channel[i];
        sum += sample * sample;
      }
      const rms = Math.sqrt(sum / numFrames);
      // Apply sensitivity and convert to a 0-to-1 range
      const level = Math.min(1.0, this.micSensitivity * rms);
      // Subtract ambient noise floor, ensure non-negative
      this.channelLevels[ch] = Math.max(0, level - this.ambientNoiseFloor);
    }

    // Send level updates to main thread
    this.port.postMessage({ levels: this.channelLevels });

    return true;
  }
}

// Register the processor with the AudioWorklet runtime
registerProcessor('channel-level-processor', ChannelLevelProcessor);