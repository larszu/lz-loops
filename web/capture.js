// Nur Mono-PCM in kurzen Blöcken übergeben. Der Ausgang bleibt stumm.
class CaptionInput extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channel=options.processorOptions?.channel||0;
    this.buf = new Float32Array(options.processorOptions?.ltc?480:1600);
    this.at = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[this.channel];
    if (channel)
      for (const sample of channel) {
        this.buf[this.at++] = sample;
        if (this.at === this.buf.length) {
          this.port.postMessage(this.buf);
          this.at = 0;
        }
      }
    return true;
  }
}
registerProcessor('caption-input', CaptionInput);
