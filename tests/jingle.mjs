import assert from 'node:assert/strict'
import {findJingleBounds,applyJingleEnvelope,encodeWav,bytesToBase64} from '../assets/jingle-audio.js'

function makeStereo(sampleRate, durationSec, generator) {
  const n = Math.round(sampleRate * durationSec)
  const L = new Float32Array(n)
  const R = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate
    const v = generator(t)
    L[i] = v
    R[i] = v * 0.92
  }
  return [L, R]
}

function rmsSlice(ch, start, end) {
  let sum = 0
  for (let i = start; i < end; i++) sum += ch[i] * ch[i]
  return Math.sqrt(sum / Math.max(1, end - start))
}

function energyAtFreq(ch, sampleRate, start, end, freq) {
  let re = 0, im = 0
  const n = end - start
  for (let i = 0; i < n; i++) {
    const phase = 2 * Math.PI * freq * i / sampleRate
    const x = ch[start + i]
    re += x * Math.cos(phase)
    im -= x * Math.sin(phase)
  }
  return Math.sqrt(re * re + im * im) / Math.max(1, n)
}

const sr = 24000

// Case 1: Natural ending with leading silence (0.3s lead silence, tone 0.3–8.8s, decay to silence by 9.2s, silence until 30s)
{
  const sig = makeStereo(sr, 30, t => {
    if (t < 0.3) return 0
    if (t <= 8.8) return 0.6 * Math.sin(2 * Math.PI * 440 * t)
    if (t <= 9.2) {
      const k = 1 - (t - 8.8) / 0.4
      return 0.6 * k * Math.sin(2 * Math.PI * 440 * t)
    }
    return 0
  })
  const bounds = findJingleBounds(sig, sr)
  const startSec = bounds.startSample / sr
  const endSec = bounds.endSample / sr
  const durSec = endSec - startSec
  assert.equal(bounds.mode, 'natural', 'Case 1 should detect natural ending')
  assert(startSec >= 0.2 && startSec <= 0.32, `Expected leading silence trim around 0.27s, got ${startSec.toFixed(3)}s`)
  assert(durSec >= 8.7 && durSec <= 9.6, `Expected duration ~8.9–9.5s, got ${durSec.toFixed(3)}s`)
  assert(durSec <= 11.5, 'Duration must not exceed 11.5s')
  const out = applyJingleEnvelope(sig, sr, bounds)
  assert.equal(out[0].at(-1), 0, 'Final sample should be exactly 0')
  assert(Math.abs(out[0][0]) < 1e-6, 'Start sample should fade in from 0')
}

// Case 2: Natural ending followed by restarted second section (tone 0–8.0s, silence 8.0–10.0s, loud restart 10.0–30.0s)
{
  const sig = makeStereo(sr, 30, t => {
    if (t < 8.0) return 0.6 * Math.sin(2 * Math.PI * 330 * t)
    if (t < 10.0) return 0
    return 0.7 * Math.sin(2 * Math.PI * 550 * t)
  })
  const bounds = findJingleBounds(sig, sr)
  const endSec = bounds.endSample / sr
  assert.equal(bounds.mode, 'natural', 'Case 2 should detect natural ending valley')
  assert(endSec >= 8.0 && endSec <= 8.6, `Expected cut in 8.0–8.6s decay valley, got ${endSec.toFixed(3)}s`)
  const out = applyJingleEnvelope(sig, sr, bounds)
  assert.equal(out[0].at(-1), 0, 'Case 2 tail should reach 0 cleanly')
  // Confirm zero energy from the 10.0s restart (550 Hz).
  const restartEnergy = rmsSlice(out[0], Math.max(0, out[0].length - Math.round(sr * 0.5)), out[0].length)
  assert(restartEnergy < 1e-4, `Expected silence at end without restart bleed, got ${restartEnergy}`)
}

// Case 3: Continuous 30s audio with phrase dip at 9.5s (dual tone 220 Hz + 5000 Hz to verify LPF warmth roll-off)
{
  const sig = makeStereo(sr, 30, t => {
    const dip = 1 - 0.65 * Math.exp(-Math.pow((t - 9.5) / 0.25, 2))
    return 0.4 * dip * (Math.sin(2 * Math.PI * 220 * t) + 0.8 * Math.sin(2 * Math.PI * 5000 * t))
  })
  const bounds = findJingleBounds(sig, sr)
  const durSec = (bounds.endSample - bounds.startSample) / sr
  const endSec = bounds.endSample / sr
  assert.equal(bounds.mode, 'outro', 'Case 3 should fall back to studio outro mode')
  assert(durSec <= 11.5, `Outro duration must be <= 11.5s, got ${durSec.toFixed(3)}s`)
  assert(endSec >= 9.9 && endSec <= 10.9, `Expected end near dip (9.5s) + 0.9s, got ${endSec.toFixed(3)}s`)
  const out = applyJingleEnvelope(sig, sr, bounds)
  const len = out[0].length
  assert.equal(out[0][len - 1], 0, 'Outro final sample should be 0')
  assert(Math.abs(out[0][len - 2] - out[0][len - 1]) < 0.01, 'Outro ending should not jump abruptly')
  const tailRms = rmsSlice(out[0], len - Math.round(sr * 0.1), len)
  const midRms = rmsSlice(out[0], Math.round(sr * 2), Math.round(sr * 3))
  assert(tailRms < midRms * 0.05, `Tail should taper smoothly (tail=${tailRms.toFixed(4)}, mid=${midRms.toFixed(4)})`)

  // Check LPF roll-off: high/low frequency ratio near the end (last 0.6s -> 0.2s) vs body (2s -> 2.4s)
  const bodyLow = energyAtFreq(out[0], sr, Math.round(sr * 2), Math.round(sr * 2.4), 220)
  const bodyHigh = energyAtFreq(out[0], sr, Math.round(sr * 2), Math.round(sr * 2.4), 5000)
  const endLow = energyAtFreq(out[0], sr, len - Math.round(sr * 0.5), len - Math.round(sr * 0.1), 220)
  const endHigh = energyAtFreq(out[0], sr, len - Math.round(sr * 0.5), len - Math.round(sr * 0.1), 5000)
  assert(endHigh / endLow < (bodyHigh / bodyLow) * 0.6, `Expected high-frequency roll-off in outro (endRatio=${(endHigh / endLow).toFixed(3)}, bodyRatio=${(bodyHigh / bodyLow).toFixed(3)})`)
}

// Case 4: WAV encoding & 1 MB / 1.4M base64 size budget
for (const [rate, dur] of [[22050, 11.5], [24000, 10.5]]) {
  const sig = makeStereo(rate, dur, t => 0.5 * Math.sin(2 * Math.PI * 440 * t))
  const wav = encodeWav(sig, rate)
  const view = new DataView(wav.buffer)
  const dec = new TextDecoder()
  assert.equal(dec.decode(wav.subarray(0, 4)), 'RIFF')
  assert.equal(dec.decode(wav.subarray(8, 12)), 'WAVE')
  assert.equal(dec.decode(wav.subarray(12, 16)), 'fmt ')
  assert.equal(dec.decode(wav.subarray(36, 40)), 'data')
  assert.equal(view.getUint32(24, true), rate)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint16(34, true), 16)
  assert(wav.length < 1048576, `WAV for ${dur}s@${rate}Hz must be < 1 MB, got ${wav.length}`)
  const dataUrl = 'data:audio/wav;base64,' + bytesToBase64(wav)
  assert(dataUrl.length < 1400000, `Data URL for ${dur}s@${rate}Hz must be < 1,400,000 chars, got ${dataUrl.length}`)
}

console.log('Jingle DSP checks passed')
