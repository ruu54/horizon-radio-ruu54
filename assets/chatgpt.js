export const AUTH_URL = 'https://auth.openai.com/api/accounts/authorize'
export const TOKEN_URL = 'https://auth.openai.com/api/accounts/oauth/token'
export const API_BASE = 'https://api.openai.com/v1'
export const RESOURCE = 'https://api.openai.com/v1'
export const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
export const REDIRECT_URI = 'http://127.0.0.1:1455/auth/callback'
export const AGENT_NAME = 'Horizon Radio'
export const AUTH_KEY = 'radioChatgptAuth'
export const HOST_KEY = 'radioChatgptHostId'
export const PENDING_KEY = 'radioChatgptPending'

const NON_TEXT_MODEL_RE = /(tts|whisper|transcribe|embed|dall-e|image|moderation|realtime|audio|sora|babbage|davinci|search-api)/i
const PREFERRED_MODEL_RE = /^(gpt-|o1|o3|o4|chatgpt)/i

let refreshInFlight = null

export function base64url(bytes) {
  let raw = ''
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i])
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomString(byteLength = 32) {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64url(bytes)
}

export async function pkceChallenge(verifier) {
  const data = new TextEncoder().encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return base64url(new Uint8Array(digest))
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return {}
  const parts = token.split('.')
  if (parts.length < 2) return {}
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((parts[1].length + 3) % 4)
    const raw = atob(padded)
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return {}
  }
}

export function buildAuthorizeUrl({ clientId, redirectUri = REDIRECT_URI, state, nonce, codeChallenge, hostId }) {
  const isDynamic = !clientId || clientId === 'dynamic_agent_client'
  const params = new URLSearchParams({
    client_id: isDynamic ? 'dynamic_agent_client' : clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    resource: RESOURCE,
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    ext_agent_host_id: hostId
  })
  if (isDynamic) params.set('agent_name_hint', AGENT_NAME)
  return AUTH_URL + '?' + params.toString()
}

export function parseCallbackUrl(rawUrl, expectedState, fallbackClientId = '') {
  if (!rawUrl || typeof rawUrl !== 'string') throw Error('Invalid callback URL.')
  let url
  try {
    url = new URL(rawUrl.trim())
  } catch {
    throw Error('Callback URL could not be parsed. Paste the full http://127.0.0.1:1455/auth/callback?... URL.')
  }
  const params = url.searchParams
  const err = params.get('error')
  if (err) {
    const desc = params.get('error_description')
    throw Error('ChatGPT sign-in failed: ' + (desc || err))
  }
  const state = params.get('state') || ''
  if (!expectedState || state !== expectedState) {
    throw Error('Sign-in state mismatch. Start Sign in with ChatGPT again.')
  }
  const code = params.get('code') || ''
  if (!code) throw Error('Callback URL is missing the authorization code.')
  const clientId = params.get('client_id') || fallbackClientId || ''
  if (!clientId || clientId === 'dynamic_agent_client') {
    throw Error('OpenAI did not return a registered client_id. Try signing in again.')
  }
  const scope = params.get('scope') || ''
  return { code, clientId, scope }
}

export function cleanSpokenScript(text) {
  if (!text) return ''
  return String(text)
    .replace(/\(\s*\[[^\]]+\]\(https?:\/\/[^)]+\)\s*\)/g, '')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .split(/\r?\n/)
    .map(line => line.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;!?])/g, '$1').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function hasGroundingInResponse(response) {
  if (!response || typeof response !== 'object') return false
  for (const item of response.output || []) {
    if (item?.type === 'web_search_call') return true
    for (const part of item?.content || []) {
      if (part?.annotations?.some(a => a?.type === 'url_citation')) return true
    }
  }
  return false
}

function extractResponseText(response) {
  if (!response || typeof response !== 'object') return ''
  const chunks = []
  for (const item of response.output || []) {
    for (const part of item?.content || []) {
      if (part?.type === 'output_text' && typeof part.text === 'string') chunks.push(part.text)
    }
  }
  return chunks.join('')
}

export function parseResponsesSseText(raw) {
  if (!raw || typeof raw !== 'string') throw Error('ChatGPT returned an empty response stream.')
  let text = ''
  let grounded = false
  let completed = false
  const blocks = raw.split(/\r?\n\r?\n/)
  for (const block of blocks) {
    if (!block.trim()) continue
    const dataLines = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    if (!dataLines.length) continue
    const payload = dataLines.join('\n').trim()
    if (!payload || payload === '[DONE]') continue
    let event
    try {
      event = JSON.parse(payload)
    } catch {
      continue
    }
    if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
      text += event.delta
    } else if (event.type === 'response.web_search_call.completed') {
      grounded = true
    } else if (event.type === 'response.output_item.done' && event.item?.type === 'web_search_call') {
      grounded = true
    } else if (event.type === 'response.failed') {
      const code = event.response?.error?.code || ''
      const msg = event.response?.error?.message || code || 'unknown_error'
      throw Error('ChatGPT response failed: ' + msg)
    } else if (event.type === 'error') {
      const msg = event.error?.message || event.message || event.code || 'unknown_error'
      throw Error('ChatGPT stream error: ' + msg)
    } else if (event.type === 'response.completed') {
      completed = true
      if (hasGroundingInResponse(event.response)) grounded = true
      if (!text) text = extractResponseText(event.response)
    }
  }
  if (!completed) throw Error('ChatGPT response stream ended before completion.')
  return { text: cleanSpokenScript(text), grounded }
}

export async function getOrCreateHostId() {
  const stored = (await chrome.storage.local.get(HOST_KEY))[HOST_KEY]
  if (stored) return stored
  const hostId = 'urn:uuid:' + crypto.randomUUID()
  await chrome.storage.local.set({ [HOST_KEY]: hostId })
  return hostId
}

export async function getChatgptStatus() {
  const data = await chrome.storage.local.get([AUTH_KEY, PENDING_KEY])
  const auth = data[AUTH_KEY]
  const pending = data[PENDING_KEY]
  return {
    signedIn: !!(auth?.accessToken || auth?.refreshToken),
    user: auth?.user || null,
    clientId: auth?.clientId || '',
    expiresAt: auth?.expiresAt || 0,
    hasPending: !!pending
  }
}

async function exchangeToken(params) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  })
  let payload = null
  try { payload = await response.json() } catch {}
  if (!response.ok) {
    const detail = payload?.error_description || payload?.error?.message || payload?.error || ''
    const err = new Error('ChatGPT OAuth HTTP ' + response.status + (detail ? ' (' + detail + ')' : ''))
    err.status = response.status
    throw err
  }
  if (!payload?.access_token) throw Error('ChatGPT OAuth returned no access token.')
  return payload
}

async function saveTokenResult(tokens, clientId, prevAuth = null) {
  const idToken = tokens.id_token || prevAuth?.idToken || ''
  const claims = decodeJwtPayload(idToken)
  const user = (claims.sub || claims.email || claims.name)
    ? { sub: claims.sub || '', name: claims.name || '', email: claims.email || '' }
    : (prevAuth?.user || null)
  const expiresIn = Number(tokens.expires_in) || 3600
  const auth = {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || prevAuth?.refreshToken || '',
    idToken,
    clientId,
    scope: tokens.scope || prevAuth?.scope || '',
    expiresAt: Date.now() + expiresIn * 1000,
    user
  }
  await chrome.storage.local.set({ [AUTH_KEY]: auth })
  await chrome.storage.local.remove?.(PENDING_KEY)
  return auth
}

async function finalizeCallback(rawUrl, pending) {
  if (!pending) throw Error('No pending ChatGPT sign-in found. Click Sign in with ChatGPT again.')
  const { code, clientId } = parseCallbackUrl(rawUrl, pending.state, pending.fallbackClientId)
  const prevAuth = (await chrome.storage.local.get(AUTH_KEY))[AUTH_KEY] || null
  const tokens = await exchangeToken({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: pending.codeVerifier,
    redirect_uri: pending.redirectUri || REDIRECT_URI,
    resource: RESOURCE
  })
  const auth = await saveTokenResult(tokens, clientId, prevAuth)
  return { signedIn: true, user: auth.user, clientId: auth.clientId, expiresAt: auth.expiresAt, hasPending: false }
}

export async function signInChatgpt() {
  const hostId = await getOrCreateHostId()
  const prevAuth = (await chrome.storage.local.get(AUTH_KEY))[AUTH_KEY] || null
  const state = randomString(24)
  const nonce = randomString(24)
  const codeVerifier = randomString(48)
  const codeChallenge = await pkceChallenge(codeVerifier)
  const pending = {
    state,
    nonce,
    codeVerifier,
    redirectUri: REDIRECT_URI,
    fallbackClientId: prevAuth?.clientId && prevAuth.clientId !== 'dynamic_agent_client' ? prevAuth.clientId : '',
    createdAt: Date.now()
  }
  await chrome.storage.local.set({ [PENDING_KEY]: pending })
  const authUrl = buildAuthorizeUrl({
    clientId: pending.fallbackClientId,
    redirectUri: REDIRECT_URI,
    state,
    nonce,
    codeChallenge,
    hostId
  })
  if (!chrome.tabs?.create || !chrome.tabs?.onUpdated) {
    throw Error('Open this URL in your browser and paste the callback URL in Advanced Settings.')
  }
  const tab = await chrome.tabs.create({ url: authUrl, active: true })
  const tabId = tab?.id
  const callbackUrl = await new Promise((resolve, reject) => {
    let done = false
    const cleanup = () => {
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.tabs.onRemoved?.removeListener?.(onRemoved)
    }
    const finish = (err, url) => {
      if (done) return
      done = true
      cleanup()
      if (tabId != null && !err) chrome.tabs.remove?.(tabId)?.catch?.(() => {})
      if (err) reject(err)
      else resolve(url)
    }
    const onUpdated = (id, changeInfo, updatedTab) => {
      if (tabId != null && id !== tabId) return
      const candidate = changeInfo?.url || updatedTab?.url || ''
      if (candidate.startsWith(REDIRECT_URI)) finish(null, candidate)
    }
    const onRemoved = id => {
      if (tabId != null && id === tabId) {
        finish(new Error('Sign-in tab was closed before completing authorization.'))
      }
    }
    const timer = setTimeout(() => {
      finish(new Error('Sign-in timed out after 5 minutes. You can try again or paste the callback URL.'))
    }, 300000)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.tabs.onRemoved?.addListener?.(onRemoved)
  })
  return finalizeCallback(callbackUrl, pending)
}

export async function completeManualCallback(rawUrl) {
  const pending = (await chrome.storage.local.get(PENDING_KEY))[PENDING_KEY]
  return finalizeCallback(rawUrl, pending)
}

export async function signOutChatgpt() {
  refreshInFlight = null
  await chrome.storage.local.remove?.([AUTH_KEY, PENDING_KEY])
  return { signedIn: false, user: null, clientId: '', expiresAt: 0, hasPending: false }
}

export async function getAccessToken(forceRefresh = false) {
  const auth = (await chrome.storage.local.get(AUTH_KEY))[AUTH_KEY]
  if (!auth || (!auth.accessToken && !auth.refreshToken)) {
    throw Error('Sign in with ChatGPT in Advanced Settings first.')
  }
  if (!forceRefresh && auth.accessToken && Date.now() < (auth.expiresAt || 0) - 60000) {
    return auth.accessToken
  }
  if (!auth.refreshToken) {
    throw Error('ChatGPT session expired — sign in again in Advanced Settings.')
  }
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const tokens = await exchangeToken({
          grant_type: 'refresh_token',
          client_id: auth.clientId,
          refresh_token: auth.refreshToken,
          resource: RESOURCE
        })
        const updated = await saveTokenResult(tokens, auth.clientId, auth)
        return updated.accessToken
      } catch (err) {
        if (err.status === 400 || err.status === 401) {
          await chrome.storage.local.set({ [AUTH_KEY]: { ...auth, accessToken: '', expiresAt: 0 } }).catch(() => {})
          throw Error('ChatGPT session expired — sign in again in Advanced Settings.')
        }
        throw err
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}

async function authedFetch(path, options = {}, timeout = 90000) {
  let token = await getAccessToken(false)
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(API_BASE + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
      headers: {
        ...(options.headers || {}),
        Authorization: 'Bearer ' + token
      }
    })
    if (response.status === 401 && attempt === 0) {
      token = await getAccessToken(true)
      continue
    }
    if (!response.ok) {
      let detail = ''
      try {
        const payload = await response.json()
        const msg = payload?.error?.message || payload?.error
        if (msg) detail = ' (' + String(msg).slice(0, 220) + ')'
      } catch {}
      throw Error('ChatGPT HTTP ' + response.status + ' — check your sign-in status, plan allowance, and model.' + detail)
    }
    return response
  }
  throw Error('ChatGPT authorization failed.')
}

export async function listChatgptModels() {
  const response = await authedFetch('/models', { method: 'GET' }, 30000)
  const payload = await response.json()
  const rows = Array.isArray(payload?.data) ? payload.data : []
  const filtered = rows
    .map(m => m?.id)
    .filter(id => typeof id === 'string' && !NON_TEXT_MODEL_RE.test(id))
  const unique = [...new Set(filtered)]
  const preferred = unique.filter(id => PREFERRED_MODEL_RE.test(id))
  const list = preferred.length ? preferred : unique
  const rank = id => {
    const m = id.match(/^gpt-(\d+(?:\.\d+)?)/i)
    const ver = m ? parseFloat(m[1]) : 0
    const mini = /mini/i.test(id) ? 0.02 : /nano/i.test(id) ? 0.01 : 0
    return ver + mini
  }
  list.sort((a, b) => rank(b) - rank(a) || a.localeCompare(b))
  if (!list.length) throw Error('No compatible ChatGPT text models found for your account.')
  return list
}

export async function generateChatgptScript({ model, prompt, webSearch = false, timeout = 90000 }) {
  const body = {
    model,
    input: [{ role: 'user', content: prompt }],
    store: false,
    stream: true,
    ...(webSearch ? { tools: [{ type: 'web_search' }] } : {})
  }
  const response = await authedFetch('/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    },
    body: JSON.stringify(body)
  }, timeout)
  const raw = await response.text()
  return parseResponsesSseText(raw)
}
