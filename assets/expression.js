import { config } from './studio.js'
import { azureVoiceStyles, DEFAULT_AZURE_VOICES } from './azure-tts.js'

export const cues = ['chuckle', 'laugh', 'giggle', 'sigh', 'gasp', 'sob', 'whisper', 'breath']
export const levels = ['Off', 'Subtle', 'Natural', 'Animated']
export const AZURE_DEGREES = [0, 0.8, 1.25, 1.75]
const DJ_STYLE_PRIORITY = ['cheerful', 'excited', 'friendly', 'whispering', 'hopeful', 'sad', 'empathetic', 'chat', 'angry']

export function expression(s, length = 1) {
  const { model, eleven, local, cloudTts, azure, host, guest, dual } = config(s)

  if (azure) {
    const voiceList = s.azureCatalog?.voices || DEFAULT_AZURE_VOICES
    const hostStyles = azureVoiceStyles(voiceList, host)
    let available = hostStyles
    if (dual && guest) {
      const guestStyles = azureVoiceStyles(voiceList, guest)
      const shared = hostStyles.filter(st => guestStyles.includes(st))
      available = shared.length ? shared : [...new Set([...hostStyles, ...guestStyles])]
    }
    const supported = available.length > 0
    const level = supported ? (s.expressionLevel ?? 2) : 0
    const defaultAllowed = DJ_STYLE_PRIORITY.filter(st => available.includes(st))
    const fallbackAllowed = defaultAllowed.length ? defaultAllowed : available.slice(0, 8)
    const allowed = Array.isArray(s.azureStyles)
      ? available.filter(st => s.azureStyles.includes(st))
      : fallbackAllowed
    const limit = level ? Math.min([2, 3, 5, 7][length] ?? 3, [0, 2, 4, 6][level]) : 0
    const degree = AZURE_DEGREES[level] ?? 1.25
    return { mode: supported ? 'azure-ssml' : 'none', native: false, supported, level, allowed, available, limit, degree }
  }

  const native = !eleven && !local && !cloudTts && model.startsWith('gemini-3.8-')
  const bracket = !eleven && !local && !cloudTts && model === 'gemini-3.1-flash-tts-preview'
  const supported = native || bracket
  const level = supported ? (s.expressionLevel ?? 2) : 0
  const allowed = cues.filter(c => (s.voiceCues ?? cues).includes(c))
  const limit = level ? Math.min([1, 2, 3, 5][length] ?? 2, [0, 1, 3, 5][level]) : 0
  return {
    mode: native ? 'gemini-native' : bracket ? 'gemini-bracket' : 'none',
    native,
    supported,
    level,
    allowed,
    available: supported ? cues : [],
    limit,
    degree: 0
  }
}

export function direction(exchange) {
  const { mode, level, allowed, limit } = exchange
  if (!level || mode === 'none') return ''

  if (mode === 'azure-ssml') {
    return [
      'Delivery: ' + levels[level] + ' for Azure Neural TTS.',
      allowed.length && 'To control voice emotion via Azure SSML, prefix a sentence or speaker line with {style:NAME} using ONLY these exact tokens (even in translation): ' + allowed.map(c => '{style:' + c + '}').join(' ') + '.',
      'Use at most ' + (allowed.length ? limit : 0) + ' style tags across the entire script. Place right after any Host: or Guest: label.',
      'Do NOT write <laugh>, [giggle], *sigh*, XML, or raw <mstts:express-as> tags — Azure Neural only accepts the {style:NAME} tokens above.'
    ].filter(Boolean).join(' ')
  }

  if (mode === 'gemini-bracket') {
    return [
      'Delivery: ' + levels[level] + '. Vary pace, emphasis and pitch to match the emotional meaning of each line.',
      allowed.length && 'The sole exception to plain speech is optional inline vocal cues. Use these exact English bracket tokens even in translation: ' + allowed.map(c => '[' + c + ']').join(' ') + '.',
      'At most ' + (allowed.length ? limit : 0) + ' cues across the entire script. Place inside dialogue after any speaker label. Never write acting notes, {style:...} tags, cue-only lines or consecutive cues.',
      'Use laughter for a shared joke, a sigh for reflection, a gasp for surprise. Keep serious news respectful. Skip cues when they would sound forced.'
    ].filter(Boolean).join(' ')
  }

  return [
    'Delivery: ' + levels[level] + '. Vary pace, emphasis and pitch to match the emotional meaning of each line.',
    allowed.length && 'The sole exception to plain speech is optional inline vocal cues. Use these exact English tokens even in translation: ' + allowed.map(c => '<' + c + '>').join(' ') + '.',
    'At most ' + (allowed.length ? limit : 0) + ' cues across the entire script. Place inside dialogue after any speaker label. Never write acting notes, {style:...} tags, cue-only lines or consecutive cues.',
    'Use laughter for a shared joke, a sigh for reflection, a gasp for surprise. Reserve sobbing for genuinely emotional storytelling. Keep serious news respectful. Skip cues when they would sound forced.'
  ].filter(Boolean).join(' ')
}

export function cleanScript(script, exchange) {
  const { mode, allowed, limit, native } = exchange
  if (mode === 'azure-ssml') {
    const allowedSet = new Set((allowed || []).map(c => c.toLowerCase()))
    let count = 0
    return String(script || '').split('\n').map(line => {
      return line
        .replace(/<\/?(?:mstts:express-as|voice|speak|prosody|break)[^>]*>/gi, '')
        .replace(/<([^<>\n]{1,60})>|\[([^\[\]\n]{1,60})\]|\*([^*\n]{1,60})\*/g, '')
        .replace(/\{style\s*:\s*([a-z0-9-]+)\s*\}/gi, (_raw, name) => {
          const style = name.toLowerCase()
          if (!allowedSet.has(style) || count >= limit) return ''
          count++
          return '{style:' + style + '}'
        })
        .replace(/[ \t]+/g, ' ')
        .trim()
    }).join('\n').trim()
  }

  let count = 0
  return String(script || '').split('\n').map(line => {
    let previous = -100
    return line
      .replace(/\{style\s*:\s*[a-z0-9-]+\s*\}/gi, '')
      .replace(/<([^<>\n]{1,60})>|\[([^\[\]\n]{1,60})\]|\*([^*\n]{1,60})\*/g, (raw, a, b, c, index) => {
        const cue = (a || b || c).trim().toLowerCase().replace(/s$/, '')
        if (!allowed.includes(cue) || count >= limit || index - previous < 12) return ''
        previous = index
        count++
        return native ? '<' + (cue === 'whisper' ? 'whispers' : cue) + '>' : '[' + cue + ']'
      })
      .replace(/[ \t]+/g, ' ')
      .trim()
  }).join('\n').trim()
}
