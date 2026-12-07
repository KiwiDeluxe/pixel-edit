// 8-BIT SES EFEKTİ (bitcrusher): önizlemede ses kartının kendi iş parçacığında (AudioWorklet) çalışır.
// AYNI hesap export'ta exporter.js'teki crushSamples'ta var: ikisini birlikte değiştir.
/*
  İki şey yapar:
  1. BITS: sesin "basamak" sayısını azaltır. 16 bit = 65536 basamak (temiz), 4 bit = 16 basamak (cızırtılı, retro).
  2. RATE: saniyede kaç örnek alınacağı. 4000 Hz = eski oyun konsolları gibi boğuk/metalik.
     Her yeni örnek gelene kadar bir öncekini tutarak (sample & hold) yapılır.
  MIX: efektin ne kadarı duyulsun (0 = hiç, 1 = tamamen).
*/
class CrusherProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 16, minValue: 1, maxValue: 16, automationRate: 'k-rate' },
      { name: 'rate', defaultValue: 48000, minValue: 100, maxValue: 48000, automationRate: 'k-rate' },
      { name: 'mix', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.phase = 1;
    this.held = [0, 0];
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const mix = parameters.mix[0];
    if (!input.length) return true;
    if (mix <= 0) {
      input.forEach((channel, c) => output[c].set(channel));
      return true;
    }
    const q = Math.pow(2, Math.round(parameters.bits[0]) - 1);
    const step = Math.min(1, parameters.rate[0] / sampleRate);
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      this.phase += step;
      const take = this.phase >= 1;
      if (take) this.phase -= 1;
      for (let c = 0; c < input.length; c++) {
        const x = input[c][i];
        if (take) this.held[c] = Math.round(x * q) / q;
        output[c][i] = x * (1 - mix) + this.held[c] * mix;
      }
    }
    return true;
  }
}

registerProcessor('pixel-crusher', CrusherProcessor);
