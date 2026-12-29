import { bytesToBase64 } from './local-tts.js'

export const AZURE_REGIONS = [
  'eastus', 'eastus2', 'westus', 'westus2', 'westus3', 'centralus',
  'southeastasia', 'eastasia', 'japaneast', 'koreacentral',
  'westeurope', 'northeurope', 'uksouth', 'australiaeast', 'centralindia'
]

export const AZURE_TIERS = [
  ['neural', 'Azure Neural (500K free/mo)'],
  ['dragonhd', 'Azure DragonHD (paid)']
]

export const DEFAULT_AZURE_VOICES = [
  { id: 'en-US-JennyNeural', label: 'Jenny · en-US · Female · 12 styles', locale: 'en-US', gender: 'Female', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified', 'chat', 'empathetic', 'unfriendly'] },
  { id: 'en-US-AriaNeural', label: 'Aria · en-US · Female · 13 styles', locale: 'en-US', gender: 'Female', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified', 'chat', 'empathetic', 'narration-professional', 'newscast-casual'] },
  { id: 'en-US-GuyNeural', label: 'Guy · en-US · Male · 10 styles', locale: 'en-US', gender: 'Male', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified', 'newscast'] },
  { id: 'en-US-DavisNeural', label: 'Davis · en-US · Male · 10 styles', locale: 'en-US', gender: 'Male', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified', 'chat'] },
  { id: 'en-US-JaneNeural', label: 'Jane · en-US · Female · 9 styles', locale: 'en-US', gender: 'Female', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified'] },
  { id: 'en-US-TonyNeural', label: 'Tony · en-US · Male · 9 styles', locale: 'en-US', gender: 'Male', tier: 'neural', styles: ['cheerful', 'excited', 'friendly', 'sad', 'angry', 'whispering', 'hopeful', 'shouting', 'terrified'] },
  { id: 'en-GB-SoniaNeural', label: 'Sonia · en-GB · Female · 2 styles', locale: 'en-GB', gender: 'Female', tier: 'neural', styles: ['cheerful', 'sad'] },
  { id: 'en-GB-RyanNeural', label: 'Ryan · en-GB · Male · 4 styles', locale: 'en-GB', gender: 'Male', tier: 'neural', styles: ['cheerful', 'chat', 'whispering', 'sad'] },
  { id: 'ja-JP-NanamiNeural', label: 'Nanami · ja-JP · Female · 3 styles', locale: 'ja-JP', gender: 'Female', tier: 'neural', styles: ['chat', 'cheerful', 'customerservice'] },
  { id: 'ja-JP-KeitaNeural', label: 'Keita · ja-JP · Male', locale: 'ja-JP', gender: 'Male', tier: 'neural', styles: [] },
  { id: 'id-ID-GadisNeural', label: 'Gadis · id-ID · Female', locale: 'id-ID', gender: 'Female', tier: 'neural', styles: [] },
  { id: 'id-ID-ArdiNeural', label: 'Ardi · id-ID · Male', locale: 'id-ID', gender: 'Male', tier: 'neural', styles: [] },
  { id: 'cs-CZ-VlastaNeural', label: 'Vlasta · cs-CZ · Female', locale: 'cs-CZ', gender: 'Female', tier: 'neural', styles: [] },
  { id: 'cs-CZ-AntoninNeural', label: 'Antonin · cs-CZ · Male', locale: 'cs-CZ', gender: 'Male', tier: 'neural', styles: [] }
]

const LANG_DEFAULTS = {
  en: 'en-US',
  id: 'id-ID',
  ja: 'ja-JP',
  cs: 'cs-CZ'
}

export function normalizeAzureRegion(region) {
  const clean = String(region || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\.tts\.speech\.microsoft\.com.*$/, '')
    .replace(/\s+/g, '')
  if (!clean) return 'eastus'
  if (!/^[a-z0-9-]+$/.test(clean)) {
    throw Error('Enter a valid Azure Speech region (for example eastus, southeastasia, japaneast).')
  }
  return clean
}

export function azureVoiceTier(shortName) {
  return /DragonHD/i.test(String(shortName || '')) ? 'dragonhd' : 'neural'
}

export function azureVoiceLocale(shortName, fallbackLang = 'en') {
  const match = String(shortName || '').match(/^([a-z]{2,3}-[A-Z]{2})-/)
  if (match) return match[1]
  return LANG_DEFAULTS[fallbackLang] || 'en-US'
}

export function parseAzureVoices(payload) {
  const raw = Array.isArray(payload) ? payload : []
  const seen = new Set()
  const out = []
  for (const v of raw) {
    const id = String(v?.ShortName || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const locale = String(v.Locale || azureVoiceLocale(id, '')).trim() || 'en-US'
    const gender = String(v.Gender || '').trim()
    const styles = Array.isArray(v.StyleList)
      ? [...new Set(v.StyleList.map(s => String(s || '').trim().toLowerCase()).filter(Boolean))]
      : []
    const display = String(v.DisplayName || id.replace(/^[a-z]{2,3}-[A-Z]{2}-/, '').replace(/Neural$/i, '')).trim()
    const tier = azureVoiceTier(id)
    const styleNote = styles.length ? styles.length + ' style' + (styles.length === 1 ? '' : 's') : ''
    out.push({
      id,
      locale,
      gender,
      tier,
      styles,
      label: [display, locale, gender, styleNote].filter(Boolean).join(' · ')
    })
  }
  return out
}

export function filterAzureVoices(list, tier = 'neural', lang = 'en') {
  const source = Array.isArray(list) && list.length ? list : DEFAULT_AZURE_VOICES
  const activeTier = tier === 'dragonhd' ? 'dragonhd' : 'neural'
  const prefix = (lang && lang !== 'en' ? lang : 'en') + '-'
  const matching = source.filter(v => v.tier === activeTier)
  const rows = matching.length ? matching : source
  const sorted = [...rows].sort((a, b) => {
    const aLang = (a.locale || '').toLowerCase().startsWith(prefix) ? 1 : 0
    const bLang = (b.locale || '').toLowerCase().startsWith(prefix) ? 1 : 0
    if (bLang !== aLang) return bLang - aLang
    const aHas = (a.styles?.length || 0) > 0 ? 1 : 0
    const bHas = (b.styles?.length || 0) > 0 ? 1 : 0
    if (bHas !== aHas) return bHas - aHas
    return a.id.localeCompare(b.id)
  })
  return sorted.map(v => [v.id, v.label])
}

export function azureVoiceStyles(list, voiceId) {
  const sources = [Array.isArray(list) ? list : [], DEFAULT_AZURE_VOICES]
  for (const src of sources) {
    const hit = src.find(v => v?.id === voiceId)
    if (hit && Array.isArray(hit.styles)) return hit.styles
  }
  return []
}

export function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function parseStyleSegments(text, allowedStyles = []) {
  const allowed = new Set(allowedStyles.map(s => String(s || '').trim().toLowerCase()).filter(Boolean))
  const re = /\{style\s*:\s*([a-z0-9-]+)\s*\}/gi
  const segments = []
  let lastIndex = 0
  let currentStyle = ''
  let match
  while ((match = re.exec(String(text || ''))) !== null) {
    const chunk = String(text).slice(lastIndex, match.index).trim()
    if (chunk) segments.push({ style: currentStyle, text: chunk })
    const candidate = match[1].toLowerCase()
    currentStyle = allowed.has(candidate) ? candidate : ''
    lastIndex = re.lastIndex
  }
  const tail = String(text || '').slice(lastIndex).trim()
  if (tail) segments.push({ style: currentStyle, text: tail })
  return segments
}

export function buildAzureSsml({
  turns,
  host,
  guest = '',
  language = 'en',
  voiceList = DEFAULT_AZURE_VOICES,
  styleDegree = 1.25,
  defaultStyle = '',
  speakingRate = 1
}) {
  const degree = Math.max(0.01, Math.min(2.0, Number(styleDegree) || 1.0)).toFixed(2)
  const rootLang = azureVoiceLocale(host, language)
  const rate = Number(speakingRate) || 1
  const rateAttr = Math.abs(rate - 1) > 0.01
    ? (rate >= 1 ? '+' : '') + Math.round((rate - 1) * 100) + '%'
    : ''

  const body = turns.map((turn, idx) => {
    const voiceId = turn.speaker === 'Guest' && guest ? guest : host
    const supported = azureVoiceStyles(voiceList, voiceId)
    const fallbackStyle = defaultStyle && supported.includes(defaultStyle.toLowerCase()) ? defaultStyle.toLowerCase() : ''
    const segments = parseStyleSegments(turn.text, supported)
    const innerParts = []
    if (idx > 0) innerParts.push('<break time="220ms"/>')
    for (const seg of segments) {
      const style = seg.style || fallbackStyle
      const escaped = escapeXml(seg.text)
      if (!escaped) continue
      if (style) {
        innerParts.push(`<mstts:express-as style="${escapeXml(style)}" styledegree="${degree}">${escaped}</mstts:express-as>`)
      } else {
        innerParts.push(escaped)
      }
    }
    const content = rateAttr
      ? `<prosody rate="${rateAttr}">${innerParts.join(' ')}</prosody>`
      : innerParts.join(' ')
    return `<voice name="${escapeXml(voiceId)}">${content}</voice>`
  }).join('')

  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${escapeXml(rootLang)}">${body}</speak>`
}

export async function fetchAzureCatalog(apiKey, region = 'eastus', timeout = 30000) {
  const key = (apiKey || '').trim()
  if (!key) throw Error('Enter your Azure Speech key in Advanced Settings.')
  const reg = normalizeAzureRegion(region)
  const response = await fetch(`https://${reg}.tts.speech.microsoft.com/cognitiveservices/voices/list`, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'Ocp-Apim-Subscription-Key': key }
  })
  if (!response.ok) {
    let detail = ''
    try {
      const txt = await response.text()
      if (txt) detail = ' (' + txt.slice(0, 180) + ')'
    } catch {}
    throw Error('Azure Speech HTTP ' + response.status + ' — check key and region (' + reg + ').' + detail)
  }
  const voices = parseAzureVoices(await response.json())
  if (!voices.length) throw Error('Azure Speech returned no voices for region ' + reg + '.')
  const models = AZURE_TIERS.filter(([id]) => voices.some(v => v.tier === id)).map(([id]) => id)
  return { models: models.length ? models : ['neural'], voices }
}

export async function synthesizeAzureSpeech({
  apiKey,
  region = 'eastus',
  turns,
  host,
  guest = '',
  language = 'en',
  voiceList = DEFAULT_AZURE_VOICES,
  styleDegree = 1.25,
  defaultStyle = '',
  speakingRate = 1,
  timeout = 90000
}) {
  const key = (apiKey || '').trim()
  if (!key) throw Error('Enter your Azure Speech key in Advanced Settings.')
  if (!turns?.length) throw Error('No script text to synthesize.')
  const reg = normalizeAzureRegion(region)
  const ssml = buildAzureSsml({ turns, host, guest, language, voiceList, styleDegree, defaultStyle, speakingRate })
  const response = await fetch(`https://${reg}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
      'User-Agent': 'HorizonRadio'
    },
    body: ssml
  })
  if (!response.ok) {
    let detail = ''
    try {
      const txt = await response.text()
      if (txt) detail = ' (' + txt.slice(0, 220) + ')'
    } catch {}
    throw Error('Azure Speech HTTP ' + response.status + ' — check key, region (' + reg + '), quota, and voice name.' + detail)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!bytes.byteLength) throw Error('Azure Speech returned empty audio.')
  return { audio: bytesToBase64(bytes), mime: 'audio/mpeg' }
}
