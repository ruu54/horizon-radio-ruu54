export const LOCAL_PRESETS = {
  kokoro: {
    id: 'kokoro',
    label: 'Kokoro 82M',
    url: 'http://127.0.0.1:8880',
    model: 'kokoro',
    host: 'af_heart',
    guest: 'am_michael',
    list: [
      ['af_heart', 'Heart · US Female (Warm)'],
      ['af_bella', 'Bella · US Female (Bright)'],
      ['af_sky', 'Sky · US Female (Light)'],
      ['af_nicole', 'Nicole · US Female (Whisper/Soft)'],
      ['af_sarah', 'Sarah · US Female (Clear)'],
      ['af_nova', 'Nova · US Female (Upbeat)'],
      ['am_michael', 'Michael · US Male (Radio)'],
      ['am_adam', 'Adam · US Male (Deep)'],
      ['am_fenrir', 'Fenrir · US Male (Energetic)'],
      ['am_echo', 'Echo · US Male (Smooth)'],
      ['bf_emma', 'Emma · UK Female'],
      ['bm_george', 'George · UK Male'],
      ['jf_alpha', 'Alpha · Japanese Female'],
      ['jm_kumo', 'Kumo · Japanese Male']
    ]
  },
  edge: {
    id: 'edge',
    label: 'Edge TTS',
    url: 'http://127.0.0.1:5050',
    model: 'edge-tts',
    host: 'en-US-GuyNeural',
    guest: 'en-US-AriaNeural',
    list: [
      ['en-US-GuyNeural', 'Guy · en-US · Male'],
      ['en-US-AriaNeural', 'Aria · en-US · Female'],
      ['en-US-JennyNeural', 'Jenny · en-US · Female'],
      ['en-US-ChristopherNeural', 'Christopher · en-US · Male'],
      ['en-GB-SoniaNeural', 'Sonia · en-GB · Female'],
      ['en-GB-RyanNeural', 'Ryan · en-GB · Male'],
      ['id-ID-GadisNeural', 'Gadis · id-ID · Female'],
      ['id-ID-ArdiNeural', 'Ardi · id-ID · Male'],
      ['ja-JP-NanamiNeural', 'Nanami · ja-JP · Female'],
      ['ja-JP-KeitaNeural', 'Keita · ja-JP · Male'],
      ['cs-CZ-VlastaNeural', 'Vlasta · cs-CZ · Female'],
      ['cs-CZ-AntoninNeural', 'Antonin · cs-CZ · Male']
    ]
  }
}

export function localPresetConfig(preset) {
  return LOCAL_PRESETS[preset === 'edge' ? 'edge' : 'kokoro']
}

export function normalizeLocalBaseUrl(rawUrl, fallback = 'http://127.0.0.1:8880') {
  const input = (rawUrl ?? '').trim() || fallback
  let parsed
  try {
    parsed = new URL(input)
  } catch {
    throw Error('Enter a valid local TTS server URL (for example http://127.0.0.1:8880).')
  }
  if (!/^https?:$/i.test(parsed.protocol)) {
    throw Error('Local TTS URL must start with http:// or https://.')
  }
  const cleanedPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/v1\/(audio\/speech|audio\/voices|models)$/i, '')
    .replace(/\/v1$/i, '')
    .replace(/\/+$/, '')
  return parsed.origin + cleanedPath
}

export function parseLocalVoices(payload) {
  const raw = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.voices)
      ? payload.voices
      : Array.isArray(payload?.data)
        ? payload.data
        : []
  const seen = new Set()
  const out = []
  for (const item of raw) {
    let id = ''
    let label = ''
    if (typeof item === 'string') {
      id = item.trim()
      label = id
    } else if (Array.isArray(item) && item.length >= 1) {
      id = String(item[0] ?? '').trim()
      label = String(item[1] ?? id).trim() || id
    } else if (item && typeof item === 'object') {
      id = String(item.id ?? item.voice_id ?? item.ShortName ?? item.name ?? '').trim()
      const parts = [
        item.name && item.name !== id ? item.name : '',
        item.locale && !(item.name || '').includes(item.locale) ? item.locale : '',
        item.gender && !(item.name || '').includes(item.gender) ? item.gender : ''
      ].filter(Boolean)
      label = parts.length ? parts.join(' · ') : id
    }
    if (id && !seen.has(id)) {
      seen.add(id)
      out.push([id, label || id])
    }
  }
  return out
}

export function detectAudioMime(bytes, contentType = '') {
  if (bytes && bytes.byteLength >= 12) {
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) {
      return 'audio/wav'
    }
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return 'audio/ogg'
    }
    if ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
      return 'audio/mpeg'
    }
  }
  const cleanType = (contentType || '').split(';')[0].trim().toLowerCase()
  if (cleanType.startsWith('audio/')) return cleanType
  return 'audio/mpeg'
}

export function parseWav(bytes) {
  if (!bytes || bytes.byteLength < 44) throw Error('Invalid WAV audio returned by local TTS.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (offset) => String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw Error('Invalid WAV header returned by local TTS.')
  let offset = 12
  let fmt = null
  let pcm = null
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset)
    const size = view.getUint32(offset + 4, true)
    const start = offset + 8
    const end = Math.min(bytes.byteLength, start + size)
    if (id === 'fmt ' && size >= 16) {
      fmt = {
        audioFormat: view.getUint16(start, true),
        channels: view.getUint16(start + 2, true),
        sampleRate: view.getUint32(start + 4, true),
        byteRate: view.getUint32(start + 8, true),
        blockAlign: view.getUint16(start + 12, true),
        bitsPerSample: view.getUint16(start + 14, true)
      }
    } else if (id === 'data') {
      pcm = bytes.subarray(start, end)
    }
    offset = start + size + (size % 2)
  }
  if (!fmt || !pcm) throw Error('Incomplete WAV chunks returned by local TTS.')
  return { ...fmt, pcm }
}

export function stitchWavBuffers(buffers, gapMs = 220) {
  if (!buffers.length) throw Error('No audio buffers to stitch.')
  if (buffers.length === 1) return buffers[0]
  const parsed = buffers.map(parseWav)
  const { audioFormat, channels, sampleRate, bitsPerSample } = parsed[0]
  const blockAlign = parsed[0].blockAlign || channels * Math.ceil(bitsPerSample / 8)
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i].audioFormat !== audioFormat ||
        parsed[i].channels !== channels ||
        parsed[i].sampleRate !== sampleRate ||
        parsed[i].bitsPerSample !== bitsPerSample) {
      throw Error('Local TTS voices returned mismatched WAV formats.')
    }
  }
  const gapFrames = Math.max(0, Math.round(sampleRate * gapMs / 1000))
  const gapBytes = gapFrames * blockAlign
  let dataSize = gapBytes * (parsed.length - 1)
  for (const part of parsed) dataSize += part.pcm.byteLength
  const out = new Uint8Array(44 + dataSize)
  const view = new DataView(out.buffer)
  const writeTag = (off, s) => { for (let i = 0; i < 4; i++) out[off + i] = s.charCodeAt(i) }
  writeTag(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeTag(8, 'WAVE')
  writeTag(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, audioFormat, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bitsPerSample, true)
  writeTag(36, 'data')
  view.setUint32(40, dataSize, true)
  let cursor = 44
  for (let i = 0; i < parsed.length; i++) {
    out.set(parsed[i].pcm, cursor)
    cursor += parsed[i].pcm.byteLength
    if (i < parsed.length - 1) cursor += gapBytes
  }
  return out
}

export function stripMp3Tags(bytes) {
  let start = 0
  let end = bytes.byteLength
  if (end >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const tagSize = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f)
    const footer = (bytes[5] & 0x10) ? 10 : 0
    const next = 10 + tagSize + footer
    if (next < end) start = next
  }
  if (end - start >= 128 &&
      bytes[end - 128] === 0x54 && bytes[end - 127] === 0x41 && bytes[end - 126] === 0x47) {
    end -= 128
  }
  return bytes.subarray(start, end)
}

export function stitchMp3Buffers(buffers) {
  if (!buffers.length) throw Error('No audio buffers to stitch.')
  if (buffers.length === 1) return buffers[0]
  const chunks = buffers.map(stripMp3Tags)
  let total = 0
  for (const chunk of chunks) total += chunk.byteLength
  const out = new Uint8Array(total)
  let cursor = 0
  for (const chunk of chunks) {
    out.set(chunk, cursor)
    cursor += chunk.byteLength
  }
  return out
}

export function bytesToBase64(bytes) {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384) {
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  }
  return btoa(raw)
}

export const NATIVE_HOST = 'com.horizonradio.localtts'

export function inferLocalEngine(baseUrl, preset) {
  if (preset === 'edge' || /:5050\b/.test(baseUrl || '')) return 'edge'
  return 'kokoro'
}

export async function pingLocalHealth(base, timeoutMs = 1500) {
  try {
    const res = await fetch(base + '/health', {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs)
    })
    return !!res.ok
  } catch {
    return false
  }
}

function sendNative(payload) {
  return new Promise((resolve, reject) => {
    try {
      const maybe = chrome.runtime.sendNativeMessage(NATIVE_HOST, payload, response => {
        const err = chrome.runtime.lastError
        if (err) reject(new Error(err.message))
        else resolve(response)
      })
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(resolve, reject)
      }
    } catch (err) {
      reject(err)
    }
  })
}

export async function ensureLocalServer(rawUrl, preset = 'kokoro', { waitMs = 15000 } = {}) {
  const cfg = localPresetConfig(preset)
  const base = normalizeLocalBaseUrl(rawUrl, cfg.url)
  if (await pingLocalHealth(base)) {
    return { running: true, autoStarted: false, url: base }
  }
  const host = new URL(base).hostname
  const isLoopback = host === '127.0.0.1' || host === 'localhost'
  if (!isLoopback || typeof globalThis.chrome?.runtime?.sendNativeMessage !== 'function') {
    return { running: false, needsInstall: false, url: base }
  }
  let res
  try {
    res = await sendNative({ action: 'start', engine: inferLocalEngine(base, preset) })
  } catch (err) {
    return { running: false, needsInstall: true, extId: chrome.runtime?.id || '', url: base, error: err?.message || String(err) }
  }
  if (!res?.ok) {
    return { running: false, needsInstall: false, url: base, error: res?.error || 'Could not start local TTS server.' }
  }
  const deadline = Date.now() + waitMs
  while (Date.now() < deadline) {
    if (await pingLocalHealth(base, 1200)) {
      return { running: true, autoStarted: !res.alreadyRunning, url: base }
    }
    await new Promise(r => setTimeout(r, 500))
  }
  return { running: false, starting: true, url: base }
}

export async function fetchLocalCatalog(rawUrl, preset = 'kokoro') {
  const cfg = localPresetConfig(preset)
  const base = normalizeLocalBaseUrl(rawUrl, cfg.url)
  const scriptHint = cfg.id === 'edge'
    ? 'uv run --python 3.11 local-tts/edge-tts-server.py'
    : 'uv run --python 3.11 local-tts/kokoro-server.py'
  let autoStarted = false
  let voicesRes
  try {
    voicesRes = await fetch(base + '/v1/audio/voices', {
      method: 'GET',
      signal: AbortSignal.timeout(10000)
    })
  } catch {
    const startRes = await ensureLocalServer(base, cfg.id)
    if (startRes.running) {
      autoStarted = !!startRes.autoStarted
      try {
        voicesRes = await fetch(base + '/v1/audio/voices', {
          method: 'GET',
          signal: AbortSignal.timeout(10000)
        })
      } catch {
        throw Error('Could not reach local TTS at ' + base + '. Start it with: ' + scriptHint)
      }
    } else if (startRes.starting) {
      throw Error('Local TTS server is starting in the background (Kokoro downloads ~340 MB on first run). Wait a moment and click Test & load local voices again.')
    } else if (startRes.needsInstall) {
      throw Error('Could not reach local TTS at ' + base + '. Run once to enable 1-click auto-start: local-tts\\install-autostart.bat ' + (startRes.extId || '<extension-id>') + ' (or run ' + scriptHint + ')')
    } else {
      throw Error(startRes.error || ('Could not reach local TTS at ' + base + '. Start it with: ' + scriptHint))
    }
  }
  if (!voicesRes.ok) {
    throw Error('Local TTS HTTP ' + voicesRes.status + ' at ' + base + '/v1/audio/voices. Start it with: ' + scriptHint)
  }
  const list = parseLocalVoices(await voicesRes.json())
  if (!list.length) throw Error('Local TTS at ' + base + ' returned no voices.')
  let models = [cfg.model]
  try {
    const modelsRes = await fetch(base + '/v1/models', {
      method: 'GET',
      signal: AbortSignal.timeout(5000)
    })
    if (modelsRes.ok) {
      const data = await modelsRes.json()
      const ids = (Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [])
        .map(m => typeof m === 'string' ? m : m?.id)
        .filter(id => typeof id === 'string' && id.trim())
      if (ids.length) models = [...new Set(ids)]
    }
  } catch {}
  return { models, list, autoStarted }
}

export async function synthesizeLocalSpeech({ baseUrl, model, turns, host, guest, speed = 1, timeout = 90000 }) {
  const base = normalizeLocalBaseUrl(baseUrl)
  const responseFormat = /edge/i.test(model || '') ? 'mp3' : 'wav'
  const engine = /edge/i.test(model || '') ? 'edge' : inferLocalEngine(base)
  const buffers = []
  let contentType = ''
  for (let idx = 0; idx < turns.length; idx++) {
    const turn = turns[idx]
    const voice = turn.speaker === 'Guest' && guest ? guest : host
    const doPost = () => fetch(base + '/v1/audio/speech', {
      method: 'POST',
      signal: AbortSignal.timeout(timeout),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'kokoro',
        input: turn.text,
        voice,
        response_format: responseFormat,
        speed: Number(speed) || 1
      })
    })
    let response
    try {
      response = await doPost()
    } catch {
      if (idx === 0) {
        const startRes = await ensureLocalServer(base, engine, { waitMs: 12000 })
        if (startRes.running) {
          response = await doPost()
        } else if (startRes.starting) {
          throw Error('Local TTS server is still starting up. Try again in a moment.')
        }
      }
      if (!response) {
        throw Error('Could not reach local TTS at ' + base + '. Make sure your Kokoro or Edge TTS server is running.')
      }
    }
    if (!response.ok) {
      let detail = ''
      try {
        const text = await response.text()
        if (text) detail = ' (' + text.slice(0, 180) + ')'
      } catch {}
      throw Error('Local TTS HTTP ' + response.status + detail)
    }
    if (!contentType) contentType = response.headers?.get?.('content-type') || ''
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (!bytes.byteLength) throw Error('Local TTS returned empty audio.')
    buffers.push(bytes)
  }
  const mime = detectAudioMime(buffers[0], contentType)
  let merged
  if (buffers.length === 1) {
    merged = buffers[0]
  } else if (mime === 'audio/wav') {
    merged = stitchWavBuffers(buffers)
  } else if (mime === 'audio/mpeg') {
    merged = stitchMp3Buffers(buffers)
  } else {
    let total = 0
    for (const b of buffers) total += b.byteLength
    merged = new Uint8Array(total)
    let cursor = 0
    for (const b of buffers) { merged.set(b, cursor); cursor += b.byteLength }
  }
  return { audio: bytesToBase64(merged), mime }
}
