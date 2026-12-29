import { stitchWavBuffers, bytesToBase64 } from './local-tts.js'

export const CLOUD_TTS_BASE = 'https://texttospeech.googleapis.com/v1'
export const CLOUD_TTS_TIERS = ['Chirp3-HD', 'Neural2', 'Wavenet', 'Standard']

const LANG_DEFAULTS = {
  en: 'en-US',
  id: 'id-ID',
  ja: 'ja-JP',
  cs: 'cs-CZ'
}

export const DEFAULT_CLOUD_VOICES = [
  { id: 'en-US-Chirp3-HD-Kore', label: 'Kore · en-US · Female', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'en-US-Chirp3-HD-Puck', label: 'Puck · en-US · Male', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'en-US-Chirp3-HD-Sulafat', label: 'Sulafat · en-US · Female', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'en-US-Chirp3-HD-Charon', label: 'Charon · en-US · Male', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'en-US-Chirp3-HD-Aoede', label: 'Aoede · en-US · Female', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'en-US-Chirp3-HD-Fenrir', label: 'Fenrir · en-US · Male', tier: 'Chirp3-HD', lang: 'en-US' },
  { id: 'id-ID-Chirp3-HD-Kore', label: 'Kore · id-ID · Female', tier: 'Chirp3-HD', lang: 'id-ID' },
  { id: 'id-ID-Chirp3-HD-Puck', label: 'Puck · id-ID · Male', tier: 'Chirp3-HD', lang: 'id-ID' },
  { id: 'id-ID-Chirp3-HD-Aoede', label: 'Aoede · id-ID · Female', tier: 'Chirp3-HD', lang: 'id-ID' },
  { id: 'id-ID-Chirp3-HD-Charon', label: 'Charon · id-ID · Male', tier: 'Chirp3-HD', lang: 'id-ID' },
  { id: 'ja-JP-Chirp3-HD-Kore', label: 'Kore · ja-JP · Female', tier: 'Chirp3-HD', lang: 'ja-JP' },
  { id: 'ja-JP-Chirp3-HD-Puck', label: 'Puck · ja-JP · Male', tier: 'Chirp3-HD', lang: 'ja-JP' },
  { id: 'cs-CZ-Chirp3-HD-Kore', label: 'Kore · cs-CZ · Female', tier: 'Chirp3-HD', lang: 'cs-CZ' },
  { id: 'cs-CZ-Chirp3-HD-Puck', label: 'Puck · cs-CZ · Male', tier: 'Chirp3-HD', lang: 'cs-CZ' },
  { id: 'en-US-Neural2-F', label: 'Neural2-F · en-US · Female', tier: 'Neural2', lang: 'en-US' },
  { id: 'en-US-Neural2-D', label: 'Neural2-D · en-US · Male', tier: 'Neural2', lang: 'en-US' },
  { id: 'ja-JP-Neural2-B', label: 'Neural2-B · ja-JP · Female', tier: 'Neural2', lang: 'ja-JP' },
  { id: 'ja-JP-Neural2-C', label: 'Neural2-C · ja-JP · Male', tier: 'Neural2', lang: 'ja-JP' },
  { id: 'en-US-Wavenet-F', label: 'Wavenet-F · en-US · Female', tier: 'Wavenet', lang: 'en-US' },
  { id: 'en-US-Wavenet-D', label: 'Wavenet-D · en-US · Male', tier: 'Wavenet', lang: 'en-US' },
  { id: 'id-ID-Wavenet-A', label: 'Wavenet-A · id-ID · Female', tier: 'Wavenet', lang: 'id-ID' },
  { id: 'id-ID-Wavenet-B', label: 'Wavenet-B · id-ID · Male', tier: 'Wavenet', lang: 'id-ID' },
  { id: 'ja-JP-Wavenet-A', label: 'Wavenet-A · ja-JP · Female', tier: 'Wavenet', lang: 'ja-JP' },
  { id: 'ja-JP-Wavenet-C', label: 'Wavenet-C · ja-JP · Male', tier: 'Wavenet', lang: 'ja-JP' },
  { id: 'cs-CZ-Wavenet-A', label: 'Wavenet-A · cs-CZ · Female', tier: 'Wavenet', lang: 'cs-CZ' },
  { id: 'en-US-Standard-F', label: 'Standard-F · en-US · Female', tier: 'Standard', lang: 'en-US' },
  { id: 'en-US-Standard-D', label: 'Standard-D · en-US · Male', tier: 'Standard', lang: 'en-US' },
  { id: 'id-ID-Standard-A', label: 'Standard-A · id-ID · Female', tier: 'Standard', lang: 'id-ID' },
  { id: 'id-ID-Standard-B', label: 'Standard-B · id-ID · Male', tier: 'Standard', lang: 'id-ID' }
]

export function cloudVoiceTier(name) {
  if (!name || typeof name !== 'string') return ''
  if (/Chirp3-HD/i.test(name)) return 'Chirp3-HD'
  if (/Neural2/i.test(name)) return 'Neural2'
  if (/Wavenet/i.test(name)) return 'Wavenet'
  if (/Standard/i.test(name)) return 'Standard'
  return ''
}

export function cloudLanguageCode(voiceName, fallbackLang = 'en') {
  const match = String(voiceName || '').match(/^([a-z]{2,3}-[A-Z]{2})-/)
  if (match) return match[1]
  return LANG_DEFAULTS[fallbackLang] || 'en-US'
}

function formatGender(ssmlGender) {
  if (!ssmlGender || ssmlGender === 'SSML_VOICE_GENDER_UNSPECIFIED') return ''
  return ssmlGender.charAt(0).toUpperCase() + ssmlGender.slice(1).toLowerCase()
}

function formatVoiceLabel(name, lang, gender) {
  const short = name.replace(/^[a-z]{2,3}-[A-Z]{2}-(?:Chirp3-HD-)?/i, '') || name
  return [short, lang, formatGender(gender)].filter(Boolean).join(' · ')
}

export function parseCloudVoices(payload) {
  const raw = Array.isArray(payload?.voices) ? payload.voices : []
  const seen = new Set()
  const out = []
  for (const v of raw) {
    const id = String(v?.name || '').trim()
    const tier = cloudVoiceTier(id)
    if (!id || !tier || seen.has(id)) continue
    seen.add(id)
    const lang = cloudLanguageCode(id, '') || v.languageCodes?.[0] || 'en-US'
    out.push({
      id,
      tier,
      lang,
      label: formatVoiceLabel(id, lang, v.ssmlGender)
    })
  }
  return out
}

export function filterCloudVoices(list, tier = 'Chirp3-HD', lang = 'en') {
  const source = Array.isArray(list) && list.length ? list : DEFAULT_CLOUD_VOICES
  const activeTier = CLOUD_TTS_TIERS.includes(tier) ? tier : 'Chirp3-HD'
  const prefix = (lang && lang !== 'en' ? lang : 'en') + '-'
  const matching = source.filter(v => v.tier === activeTier)
  const sorted = [...matching].sort((a, b) => {
    const aMatch = a.lang.toLowerCase().startsWith(prefix) ? 1 : 0
    const bMatch = b.lang.toLowerCase().startsWith(prefix) ? 1 : 0
    if (bMatch !== aMatch) return bMatch - aMatch
    return a.id.localeCompare(b.id)
  })
  return sorted.map(v => [v.id, v.label])
}

export function defaultCloudVoicesFor(tier = 'Chirp3-HD', lang = 'en', list = DEFAULT_CLOUD_VOICES) {
  const pairs = filterCloudVoices(list, tier, lang)
  const first = pairs[0]?.[0] || 'en-US-Chirp3-HD-Kore'
  const second = pairs[1]?.[0] || first
  return [first, second]
}

function base64ToBytes(b64) {
  const raw = atob(b64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export async function fetchCloudTtsCatalog(apiKey, timeout = 30000) {
  const key = (apiKey || '').trim()
  if (!key) throw Error('Enter your Google Cloud TTS API key in Advanced Settings.')
  const response = await fetch(CLOUD_TTS_BASE + '/voices', {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'X-Goog-Api-Key': key }
  })
  if (!response.ok) {
    let detail = ''
    try {
      const payload = await response.json()
      const msg = payload?.error?.message
      if (msg) detail = ' (' + String(msg).slice(0, 220) + ')'
    } catch {}
    throw Error('Google Cloud TTS HTTP ' + response.status + ' — check API key restrictions and ensure Cloud Text-to-Speech API is enabled.' + detail)
  }
  const voices = parseCloudVoices(await response.json())
  if (!voices.length) throw Error('Google Cloud TTS returned no compatible voices.')
  const models = CLOUD_TTS_TIERS.filter(t => voices.some(v => v.tier === t))
  return { models: models.length ? models : CLOUD_TTS_TIERS, voices }
}

export async function synthesizeCloudSpeech({ apiKey, turns, host, guest, language = 'en', speakingRate = 1, timeout = 90000 }) {
  const key = (apiKey || '').trim()
  if (!key) throw Error('Enter your Google Cloud TTS API key in Advanced Settings.')
  if (!turns?.length) throw Error('No script text to synthesize.')
  const isDual = turns.length > 1
  const audioEncoding = isDual ? 'LINEAR16' : 'MP3'
  const buffers = []
  let singleBase64 = ''
  for (const turn of turns) {
    const voice = turn.speaker === 'Guest' && guest ? guest : host
    const audioConfig = {
      audioEncoding,
      speakingRate: Math.max(0.25, Math.min(2, Number(speakingRate) || 1)),
      ...(isDual ? { sampleRateHertz: 24000 } : {})
    }
    const response = await fetch(CLOUD_TTS_BASE + '/text:synthesize', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
      headers: {
        'X-Goog-Api-Key': key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        input: { text: turn.text },
        voice: {
          languageCode: cloudLanguageCode(voice, language),
          name: voice
        },
        audioConfig
      })
    })
    if (!response.ok) {
      let detail = ''
      try {
        const payload = await response.json()
        const msg = payload?.error?.message
        if (msg) detail = ' (' + String(msg).slice(0, 220) + ')'
      } catch {}
      throw Error('Google Cloud TTS HTTP ' + response.status + ' — check key permissions, quota, and voice name.' + detail)
    }
    const payload = await response.json()
    if (!payload?.audioContent) throw Error('Google Cloud TTS returned no audio.')
    if (!isDual) {
      singleBase64 = payload.audioContent
    } else {
      buffers.push(base64ToBytes(payload.audioContent))
    }
  }
  if (!isDual) return { audio: singleBase64, mime: 'audio/mpeg' }
  return { audio: bytesToBase64(stitchWavBuffers(buffers, 220)), mime: 'audio/wav' }
}
