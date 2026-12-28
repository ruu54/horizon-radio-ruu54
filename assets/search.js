function upgradeThumb(thumbs) {
  if (!Array.isArray(thumbs) || !thumbs.length) return ''
  let url = thumbs[thumbs.length - 1]?.url || ''
  if (url.includes('lh3.googleusercontent.com') || url.includes('yt3.ggpht.com')) {
    url = url.replace(/=w\d+-h\d+/, '=w120-h120')
  }
  return url
}

function splitRuns(runs) {
  const groups = [[]]
  for (const run of runs || []) {
    if (run?.text?.trim() === '•') groups.push([])
    else groups[groups.length - 1].push(run)
  }
  const types = new Set(['Song', 'Video', 'Single', 'EP', 'Album'])
  return groups
    .map(group => group.map(r => r?.text || '').join('').trim())
    .filter(text => text && !types.has(text))
}

function parseListItem(item) {
  if (!item) return null
  const videoId =
    item.playlistItemData?.videoId ||
    item.navigationEndpoint?.watchEndpoint?.videoId ||
    item.doubleTapCommand?.watchEndpoint?.videoId ||
    item.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId
  if (!videoId) return null
  const title = item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text || 'Unknown'
  const parts = splitRuns(item.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs)
  const artist = parts[0] || 'Unknown Artist'
  const rawAlbum = parts[1] || ''
  const album = /^\d+:\d+$/.test(rawAlbum) ? '' : rawAlbum
  const cover = upgradeThumb(item.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails)
  return { id: videoId, title, artist, album, cover, duration: 0 }
}

function parseCardShelf(card) {
  if (!card) return null
  let videoId = card.onTap?.watchEndpoint?.videoId
  if (!videoId && Array.isArray(card.buttons)) {
    for (const btn of card.buttons) {
      const id = btn?.buttonRenderer?.command?.watchEndpoint?.videoId
      if (id) { videoId = id; break }
    }
  }
  if (!videoId) return null
  const title = card.title?.runs?.map(r => r?.text || '').join('').trim() || 'Unknown'
  const parts = splitRuns(card.subtitle?.runs)
  const artist = parts[0] || 'Unknown Artist'
  const rawAlbum = parts[1] || ''
  const album = /^\d+:\d+$/.test(rawAlbum) ? '' : rawAlbum
  const cover = upgradeThumb(card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails)
  return { id: videoId, title, artist, album, cover, duration: 0 }
}

export function parseYtmSearch(data) {
  const results = []
  const seen = new Set()
  const add = item => {
    if (!item?.id || seen.has(item.id)) return
    seen.add(item.id)
    results.push(item)
  }
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const entry of node) visit(entry)
      return
    }
    if (node.musicCardShelfRenderer) {
      add(parseCardShelf(node.musicCardShelfRenderer))
    }
    if (node.musicShelfRenderer && Array.isArray(node.musicShelfRenderer.contents)) {
      for (const entry of node.musicShelfRenderer.contents) {
        if (entry?.musicResponsiveListItemRenderer) {
          add(parseListItem(entry.musicResponsiveListItemRenderer))
        }
      }
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') visit(value)
    }
  }
  visit(data)
  return results
}

export function suggestionsToSongs(query, suggestData) {
  const trimmed = (query || '').trim()
  const list = []
  const seen = new Set()
  const push = text => {
    const clean = String(text || '').trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    list.push(clean)
  }
  if (trimmed) push(trimmed)
  const raw = Array.isArray(suggestData?.[1]) ? suggestData[1] : []
  for (const item of raw) {
    const text = typeof item === 'string' ? item : Array.isArray(item) ? item[0] : ''
    push(text)
    if (list.length >= 6) break
  }
  return list.slice(0, 6).map((title, index) => ({
    id: 'manual-' + index,
    title,
    artist: 'Search & queue on YouTube Music',
    album: '',
    cover: '',
    duration: 0
  }))
}

const PLAY_NEXT_LABELS = [
  'play next',
  'putar berikutnya',
  '次に再生',
  'přehrát jako další',
  'hören als nächstes',
  'jouer ensuite',
  'reproducir a continuación',
  'reproduzir a seguir',
  '다음에 재생'
]

export function isPlayNextLabel(text) {
  const clean = String(text || '').trim().toLowerCase()
  if (!clean) return false
  return PLAY_NEXT_LABELS.some(label => clean.includes(label))
}

function looksLikeTrack(text) {
  const s = String(text || '')
  return /\b\d+:\d{2}\b/.test(s) || /\bsong\b/i.test(s)
}

function looksLikeArtistOrCollection(text) {
  const s = String(text || '')
  const hasCollection = /\b(artist|profile|channel|monthly audience|subscribers|album|playlist|podcast|episode)\b/i.test(s)
  if (!hasCollection) return false
  return !(/\b\d+:\d{2}\b/.test(s) && /\b(song|video|plays)\b/i.test(s))
}

export function rankSearchCandidates(candidates, targetVideoId = '') {
  const scored = []
  for (let i = 0; i < (candidates || []).length; i++) {
    const c = candidates[i]
    if (!c) continue
    const text = String(c.text || '')
    const isTrack = looksLikeTrack(text)
    const isArtistCard = !!c.isCard && looksLikeArtistOrCollection(text) && !isTrack
    if (isArtistCard) continue
    let score = 3
    if (targetVideoId && c.videoId === targetVideoId) score = 0
    else if (!c.isCard && isTrack && !looksLikeArtistOrCollection(text)) score = 1
    else if (c.isCard && isTrack) score = 2
    scored.push({ candidate: c, score, index: i })
  }
  scored.sort((a, b) => a.score - b.score || a.index - b.index)
  return scored.map(row => row.candidate)
}

