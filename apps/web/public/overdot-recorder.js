class OverdotRecorder extends globalThis.AudioWorkletProcessor {
  buffer = new Float32Array(2048);
  filled = 0;

  process(inputs) {
    const source = inputs[0]?.[0];
    if (!source) return true;
    for (const sample of source) {
      this.buffer[this.filled++] = sample;
      if (this.filled === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(2048);
        this.filled = 0;
      }
    }
    return true;
  }
}

globalThis.registerProcessor('overdot-recorder', OverdotRecorder);
