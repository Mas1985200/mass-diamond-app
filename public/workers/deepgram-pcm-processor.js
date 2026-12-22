class DeepgramPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.step = sampleRate / this.targetRate;
    this.position = 0;
    this.samples = [];
    this.output = new Int16Array(1280);
    this.outputOffset = 0;
  }

  process(inputs, outputs) {
    const output = outputs[0]?.[0];
    if (output) output.fill(0);
    const channel = inputs[0]?.[0];
    if (!channel || channel.length === 0) return true;

    for (let i = 0; i < channel.length; i += 1) this.samples.push(channel[i]);

    while (this.position + 1 < this.samples.length) {
      const index = Math.floor(this.position);
      const fraction = this.position - index;
      const sample = this.samples[index] * (1 - fraction) + this.samples[index + 1] * fraction;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.output[this.outputOffset] = clamped < 0 ? clamped * 32768 : clamped * 32767;
      this.outputOffset += 1;
      this.position += this.step;

      if (this.outputOffset === this.output.length) {
        const ready = this.output.buffer;
        this.port.postMessage(ready, [ready]);
        this.output = new Int16Array(1280);
        this.outputOffset = 0;
      }
    }

    const consumed = Math.floor(this.position);
    if (consumed > 0) {
      this.samples.splice(0, consumed);
      this.position -= consumed;
    }
    return true;
  }
}

registerProcessor("deepgram-pcm-processor", DeepgramPcmProcessor);
