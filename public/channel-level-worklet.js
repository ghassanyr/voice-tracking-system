class ChannelLevelProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.sensitivity = o.sensitivity ?? 1;
    this.hostChannel = o.hostChannel ?? 0;
    this.guestChannel = o.guestChannel ?? 1;
    this.frames = 0;
    this.hostSum = 0;
    this.guestSum = 0;

    this.port.onmessage = (e) => {
      if (typeof e.data.hostChannel === 'number') this.hostChannel = e.data.hostChannel;
      if (typeof e.data.guestChannel === 'number') this.guestChannel = e.data.guestChannel;
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const host = input[Math.min(this.hostChannel, input.length - 1)];
    const guest = input[Math.min(this.guestChannel, input.length - 1)];

    for (let i = 0; i < host.length; i++) {
      this.hostSum += host[i] * host[i];
      this.guestSum += guest[i] * guest[i];
    }
    this.frames += host.length;

    if (this.frames >= 2048) {
      const gain = 5 * this.sensitivity;
      const hostLevel = Math.min(1, Math.sqrt(this.hostSum / this.frames) * gain);
      const guestLevel = Math.min(1, Math.sqrt(this.guestSum / this.frames) * gain);
      this.port.postMessage([hostLevel, guestLevel]);
      this.frames = 0;
      this.hostSum = 0;
      this.guestSum = 0;
    }
    return true;
  }
}

registerProcessor('channel-level-worklet', ChannelLevelProcessor);
