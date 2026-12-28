export function findJingleBounds(channels, sampleRate, opts = {}) {
  if (!channels?.length || !channels[0]?.length || !sampleRate) {
    throw Error('Generated audio was silent.')
  }
  const minSec = opts.minSec ?? 5.5
  const maxSec = opts.maxSec ?? 11.5
  const totalSamples = channels[0].length
  const totalSec = totalSamples / sampleRate
  const frameSize = Math.max(1, Math.round(sampleRate * 0.025))
  const frameSec = frameSize / sampleRate
  const numFrames = Math.ceil(totalSamples / frameSize)
  const frameRms = new Float32Array(numFrames)
  const active = []

  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize
    const end = Math.min(totalSamples, start + frameSize)
    let sumSq = 0
    for (let i = start; i < end; i++) {
      let mono = 0
      for (let c = 0; c < channels.length; c++) mono += channels[c][i]
      mono /= channels.length
      sumSq += mono * mono
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start))
    frameRms[f] = rms
    if (rms > 0) active.push(rms)
  }

  if (!active.length) throw Error('Generated audio was silent.')
  active.sort((a, b) => a - b)
  const refRms = active[Math.min(active.length - 1, Math.floor(0.9 * (active.length - 1)))]
  if (refRms <= 1e-6) throw Error('Generated audio was silent.')

  let firstActiveFrame = 0
  const activeThreshold = refRms * 0.04
  while (firstActiveFrame < numFrames && frameRms[firstActiveFrame] < activeThreshold) {
    firstActiveFrame++
  }
  const firstActiveSec = firstActiveFrame * frameSec
  const startSec = firstActiveSec > 0.08 ? Math.max(0, firstActiveSec - 0.03) : 0
  const startSample = Math.min(totalSamples, Math.round(startSec * sampleRate))

  if (totalSec - startSec <= maxSec) {
    const dur = totalSec - startSec
    return {
      startSample,
      endSample: totalSamples,
      mode: 'natural',
      fadeInSec: 0.015,
      fadeOutSec: Math.min(0.25, dur * 0.15)
    }
  }

  // Pass 1: Look for a natural ending / sustained quiet valley before maxSec.
  const quietFramesNeeded = Math.max(1, Math.round(0.45 / frameSec)) // 18 frames
  const softFramesNeeded = Math.max(1, Math.round(0.65 / frameSec))  // 26 frames
  const quietThreshold = refRms * 0.055
  const softThreshold = refRms * 0.09
  const tailThreshold = refRms * 0.12
  const minFrame = Math.min(numFrames - 1, Math.floor((startSec + minSec) / frameSec))
  const maxFrame = Math.min(numFrames - 1, Math.floor((startSec + maxSec) / frameSec))

  let quietRun = 0
  let softRun = 0
  let valleyStartFrame = -1

  for (let f = minFrame; f <= maxFrame; f++) {
    const rms = frameRms[f]
    if (rms <= quietThreshold) {
      quietRun++
      if (quietRun >= quietFramesNeeded) {
        valleyStartFrame = f - quietRun + 1
        break
      }
    } else {
      quietRun = 0
    }
    if (rms <= softThreshold) {
      softRun++
      if (softRun >= softFramesNeeded) {
        valleyStartFrame = f - softRun + 1
        break
      }
    } else {
      softRun = 0
    }
  }

  if (valleyStartFrame >= 0) {
    const valleyStartSec = valleyStartFrame * frameSec
    const maxEndSec = Math.min(startSec + maxSec, valleyStartSec + 0.5)
    let endFrame = valleyStartFrame
    while (endFrame < numFrames && endFrame * frameSec < maxEndSec && frameRms[endFrame] <= tailThreshold) {
      endFrame++
    }
    const endSec = Math.min(maxEndSec, Math.max(valleyStartSec + frameSec, endFrame * frameSec))
    return {
      startSample,
      endSample: Math.min(totalSamples, Math.round(endSec * sampleRate)),
      mode: 'natural',
      fadeInSec: 0.015,
      fadeOutSec: Math.min(0.4, Math.max(0.2, endSec - valleyStartSec))
    }
  }

  // Pass 2: Find the quietest phrase trough and shape a studio outro fade.
  const winHalfLeft = 4
  const winHalfRight = 5
  const smoothedRms = new Float32Array(numFrames)
  for (let f = 0; f < numFrames; f++) {
    const lo = Math.max(0, f - winHalfLeft)
    const hi = Math.min(numFrames - 1, f + winHalfRight)
    let sum = 0
    for (let k = lo; k <= hi; k++) sum += frameRms[k]
    smoothedRms[f] = sum / (hi - lo + 1)
  }

  const searchStart = Math.max(0, Math.round((startSec + 7.5) / frameSec))
  const searchEnd = Math.min(numFrames - 1, Math.round((startSec + maxSec - 0.9) / frameSec))
  let bestFrame = Math.min(numFrames - 1, Math.max(0, searchEnd))
  let bestScore = Infinity

  for (let f = searchStart; f <= searchEnd; f++) {
    const relSec = f * frameSec - startSec
    const score = smoothedRms[f] * (1 + 0.15 * Math.abs(relSec - 9.8) / 2.5)
    if (score < bestScore) {
      bestScore = score
      bestFrame = f
    }
  }

  const troughSec = bestFrame * frameSec
  const endSec = Math.min(startSec + maxSec, troughSec + 0.9)
  return {
    startSample,
    endSample: Math.min(totalSamples, Math.round(endSec * sampleRate)),
    mode: 'outro',
    fadeInSec: 0.015,
    fadeOutSec: 2.0
  }
}

export function applyJingleEnvelope(channels, sampleRate, bounds) {
  const start = Math.max(0, bounds.startSample | 0)
  const end = Math.min(channels[0].length, bounds.endSample | 0)
  const len = Math.max(0, end - start)
  const fadeInSamples = Math.min(len, Math.max(0, Math.round((bounds.fadeInSec ?? 0.015) * sampleRate)))
  const fadeOutSamples = Math.min(len, Math.max(0, Math.round((bounds.fadeOutSec ?? 0.25) * sampleRate)))
  const fadeStart = len - fadeOutSamples
  const startHz = Math.max(1100, sampleRate * 0.45)
  const endHz = 1100
  const dt = 1 / sampleRate
  const isOutro = bounds.mode === 'outro'

  return channels.map(src => {
    const out = src.slice(start, end)
    for (let i = 0; i < fadeInSamples; i++) {
      const p = fadeInSamples > 1 ? i / (fadeInSamples - 1) : 1
      out[i] *= 0.5 * (1 - Math.cos(Math.PI * p))
    }

    let lpY = 0
    let lpSeeded = false
    for (let j = 0; j < fadeOutSamples; j++) {
      const idx = fadeStart + j
      const p = fadeOutSamples > 1 ? j / (fadeOutSamples - 1) : 1
      if (isOutro) {
        const gain = Math.pow(Math.cos(p * Math.PI * 0.5), 1.6)
        let sample = out[idx]
        if (p >= 0.25) {
          if (!lpSeeded) {
            lpY = idx > 0 ? out[idx - 1] : sample
            lpSeeded = true
          }
          const lpT = (p - 0.25) / 0.75
          const cutoff = startHz * Math.pow(endHz / startHz, lpT)
          const rc = 1 / (2 * Math.PI * cutoff)
          const alpha = dt / (rc + dt)
          lpY += alpha * (sample - lpY)
          sample = lpY
        }
        out[idx] = j === fadeOutSamples - 1 ? 0 : sample * gain
      } else {
        const gain = 0.5 * (1 + Math.cos(Math.PI * p))
        out[idx] = j === fadeOutSamples - 1 ? 0 : out[idx] * gain
      }
    }
    return out
  })
}

export function encodeWav(channels, sampleRate) {
  const numChannels = channels.length
  const numFrames = channels[0].length
  let peak = 0
  for (let c = 0; c < numChannels; c++) {
    const ch = channels[c]
    for (let i = 0; i < numFrames; i++) {
      const a = Math.abs(ch[i])
      if (a > peak) peak = a
    }
  }
  const scale = peak > 1 ? 0.98 / peak : 1
  const dataBytes = numFrames * numChannels * 2
  const bytes = new Uint8Array(44 + dataBytes)
  const view = new DataView(bytes.buffer)
  const enc = new TextEncoder()
  for (const [offset, tag] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']]) {
    bytes.set(enc.encode(tag), offset)
  }
  view.setUint32(4, dataBytes + 36, true)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * 2, true)
  view.setUint16(32, numChannels * 2, true)
  view.setUint16(34, 16, true)
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][i] * scale))
      view.setInt16(offset, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true)
      offset += 2
    }
  }
  return bytes
}

export function bytesToBase64(bytes) {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384) {
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  }
  return btoa(raw)
}

function base64ToBytes(b64) {
  const raw = atob(b64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export async function finishMusicalJingle(base64Audio, mime = 'audio/mpeg') {
  void mime
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!AudioCtx) throw Error('Web Audio is unavailable in this browser.')
  const rawBytes = base64ToBytes(base64Audio)
  const ctx = new AudioCtx()
  let decoded
  try {
    decoded = await ctx.decodeAudioData(rawBytes.buffer.slice(0))
  } finally {
    await ctx.close?.().catch(() => {})
  }

  const outChannels = Math.min(2, decoded.numberOfChannels)
  const sourceChannels = []
  for (let c = 0; c < outChannels; c++) {
    sourceChannels.push(decoded.getChannelData(c))
  }

  const bounds = findJingleBounds(sourceChannels, decoded.sampleRate)
  const sliceLen = Math.max(1, bounds.endSample - bounds.startSample)
  const dur = sliceLen / decoded.sampleRate
  const targetRate = dur <= 10.5 ? 24000 : 22050
  const targetFrames = Math.max(1, Math.round(dur * targetRate))

  const offline = new OfflineAudioContext(outChannels, targetFrames, targetRate)
  const temp = offline.createBuffer(outChannels, sliceLen, decoded.sampleRate)
  for (let c = 0; c < outChannels; c++) {
    temp.copyToChannel(sourceChannels[c].slice(bounds.startSample, bounds.endSample), c)
  }
  const source = offline.createBufferSource()
  source.buffer = temp
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()

  const renderedChannels = []
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    renderedChannels.push(rendered.getChannelData(c))
  }
  const finished = applyJingleEnvelope(renderedChannels, targetRate, {
    startSample: 0,
    endSample: rendered.length,
    mode: bounds.mode,
    fadeInSec: bounds.fadeInSec,
    fadeOutSec: bounds.fadeOutSec
  })

  let wavBytes = encodeWav(finished, targetRate)
  if (wavBytes.length > 1035000 && finished.length > 1) {
    const mono = new Float32Array(finished[0].length)
    for (let i = 0; i < mono.length; i++) {
      let sum = 0
      for (let c = 0; c < finished.length; c++) sum += finished[c][i]
      mono[i] = sum / finished.length
    }
    wavBytes = encodeWav([mono], targetRate)
  }

  return {
    src: 'data:audio/wav;base64,' + bytesToBase64(wavBytes),
    seconds: (rendered.length / targetRate).toFixed(1),
    mode: bounds.mode
  }
}
