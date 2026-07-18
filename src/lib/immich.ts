const IMMICH_URL = process.env.IMMICH_URL!
const IMMICH_API_KEY = process.env.IMMICH_API_KEY!

const headers = () => ({
  'x-api-key': IMMICH_API_KEY,
  'Content-Type': 'application/json',
})

export interface ImmichPerson {
  id: string
  name: string
}

export interface ImmichExifInfo {
  dateTimeOriginal?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  make?: string | null
  model?: string | null
  lensModel?: string | null
  fNumber?: number | null
  focalLength?: number | null
  iso?: number | null
  exposureTime?: string | null
  latitude?: number | null
  longitude?: number | null
  exifImageWidth?: number | null
  exifImageHeight?: number | null
  fileSizeInByte?: number | null
  description?: string | null
  timeZone?: string | null
}

export interface ImmichAsset {
  id: string
  originalFileName: string
  type: 'IMAGE' | 'VIDEO' | string
  duration?: string | null
  localDateTime?: string | null
  people?: ImmichPerson[]
  exifInfo?: ImmichExifInfo | null
}

export interface PhotoSearchResult {
  items: ImmichAsset[]
  total: number
}

export interface ImmichAlbum {
  id: string
  albumName: string
  assetCount: number
  description?: string | null
}

export interface ImmichPlace {
  name: string
  latitude: number
  longitude: number
  admin1name?: string | null
  admin2name?: string | null
}

export interface MapMarker {
  id: string
  lat: number
  lon: number
  city?: string | null
  state?: string | null
  country?: string | null
}

export interface GeoSearchResult {
  place: ImmichPlace
  radiusKm: number
  total: number
  markers: MapMarker[]
}

export async function searchPhotos(
  query: string,
  options: { size?: number; albumIds?: string[]; type?: 'IMAGE' | 'VIDEO' } = {}
): Promise<ImmichAsset[]> {
  try {
    const body: Record<string, unknown> = {
      query,
      size: options.size ?? 50,
    }
    if (options.albumIds?.length) body.albumIds = options.albumIds
    if (options.type) body.type = options.type

    const r = await fetch(`${IMMICH_URL}/api/search/smart`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
    })
    const data = await r.json()
    return data.assets?.items || []
  } catch {
    return []
  }
}

export async function searchByMetadata(filters: {
  city?: string
  personIds?: string[]
  albumIds?: string[]
  type?: 'IMAGE' | 'VIDEO'
  size?: number
  page?: number
}): Promise<PhotoSearchResult> {
  try {
    const body: Record<string, unknown> = {
      size: filters.size ?? 50,
      page: filters.page ?? 1,
    }
    if (filters.city) body.city = filters.city
    if (filters.personIds?.length) body.personIds = filters.personIds
    if (filters.albumIds?.length) body.albumIds = filters.albumIds
    if (filters.type) body.type = filters.type

    const r = await fetch(`${IMMICH_URL}/api/search/metadata`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
    })
    const data = await r.json()
    return {
      items: data.assets?.items || [],
      total: data.assets?.total ?? data.assets?.count ?? (data.assets?.items?.length || 0),
    }
  } catch {
    return { items: [], total: 0 }
  }
}

export async function listAlbums(): Promise<ImmichAlbum[]> {
  try {
    const r = await fetch(`${IMMICH_URL}/api/albums`, { headers: headers() })
    if (!r.ok) return []
    const data = await r.json()
    const albums: ImmichAlbum[] = Array.isArray(data) ? data : data.albums || []
    return albums
      .filter(a => a.albumName?.trim())
      .map(a => ({
        id: a.id,
        albumName: a.albumName,
        assetCount: a.assetCount ?? 0,
        description: a.description,
      }))
  } catch {
    return []
  }
}

export async function listPeople(): Promise<ImmichPerson[]> {
  try {
    const r = await fetch(`${IMMICH_URL}/api/people`, { headers: headers() })
    const data = await r.json()
    const people: ImmichPerson[] = data.people || data || []
    return people.filter(p => p.name?.trim())
  } catch {
    return []
  }
}

export async function listCities(): Promise<string[]> {
  try {
    const r = await fetch(`${IMMICH_URL}/api/search/cities`, { headers: headers() })
    if (!r.ok) return []
    const data = await r.json()
    if (!Array.isArray(data)) return []
    const cities = data
      .map((item: ImmichAsset | string) =>
        typeof item === 'string' ? item : item.exifInfo?.city || null
      )
      .filter((c: string | null): c is string => !!c)
    return Array.from(new Set(cities))
  } catch {
    return []
  }
}

/** Resolve a place name to coordinates via Immich's geocoder. */
export async function searchPlaces(name: string): Promise<ImmichPlace[]> {
  try {
    const r = await fetch(
      `${IMMICH_URL}/api/search/places?name=${encodeURIComponent(name)}`,
      { headers: headers() }
    )
    if (!r.ok) return []
    const data = await r.json()
    if (!Array.isArray(data)) return []
    return data.filter(
      (p: ImmichPlace) =>
        typeof p.latitude === 'number' && typeof p.longitude === 'number' && p.name
    )
  } catch {
    return []
  }
}

/** All geo-tagged assets from Immich's map (lat/lon required). */
export async function getMapMarkers(): Promise<MapMarker[]> {
  try {
    const params = new URLSearchParams({
      withSharedAlbums: 'true',
      withPartners: 'true',
    })
    const r = await fetch(`${IMMICH_URL}/api/map/markers?${params}`, {
      headers: headers(),
    })
    if (!r.ok) return []
    const data = await r.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

export function filterMarkersNear(
  markers: MapMarker[],
  lat: number,
  lon: number,
  radiusKm: number
): MapMarker[] {
  return markers.filter(m => haversineKm(lat, lon, m.lat, m.lon) <= radiusKm)
}

function pickBestPlace(query: string, places: ImmichPlace[]): ImmichPlace | null {
  if (!places.length) return null
  const q = query.trim().toLowerCase()
  const exact = places.find(p => p.name.toLowerCase() === q)
  if (exact) return exact
  const starts = places.find(p => p.name.toLowerCase().startsWith(q))
  if (starts) return starts
  const includes = places.find(p => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()))
  return includes || places[0]
}

/**
 * Resolve a location name via Immich places, then count geo-tagged map markers nearby.
 */
export async function searchByMapLocation(
  placeQuery: string,
  options: { radiusKm?: number; markers?: MapMarker[] } = {}
): Promise<GeoSearchResult | null> {
  const places = await searchPlaces(placeQuery)
  const place = pickBestPlace(placeQuery, places)
  if (!place) return null

  const radiusKm = options.radiusKm ?? 50
  const markers = options.markers ?? (await getMapMarkers())
  const nearby = filterMarkersNear(markers, place.latitude, place.longitude, radiusKm)

  return {
    place,
    radiusKm,
    total: nearby.length,
    markers: nearby,
  }
}

/** Turn map markers into lightweight ImmichAsset stubs for sampling/enrichment. */
export function markersToAssets(markers: MapMarker[]): ImmichAsset[] {
  return markers.map(m => ({
    id: m.id,
    originalFileName: '',
    type: 'IMAGE',
    exifInfo: {
      city: m.city,
      state: m.state,
      country: m.country,
      latitude: m.lat,
      longitude: m.lon,
    },
  }))
}

export async function getAssetInfo(id: string): Promise<ImmichAsset | null> {
  try {
    const r = await fetch(`${IMMICH_URL}/api/assets/${id}`, {
      headers: headers(),
    })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

/** Public Immich web URL for sharing an asset (opens in Immich UI). */
export function getAssetShareUrl(id: string): string {
  const base = (IMMICH_URL || '').replace(/\/+$/, '')
  return `${base}/photos/${id}`
}

export async function getAssetThumbnail(id: string): Promise<{ data: Buffer; contentType: string } | null> {
  try {
    const r = await fetch(`${IMMICH_URL}/api/assets/${id}/thumbnail`, {
      headers: headers(),
    })
    if (!r.ok) return null
    const data = Buffer.from(await r.arrayBuffer())
    const contentType = r.headers.get('content-type') || 'image/jpeg'
    return { data, contentType }
  } catch {
    return null
  }
}

function parseFilename(disposition: string, fallback: string): string {
  const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)/i)
  return match?.[1] ? decodeURIComponent(match[1]) : fallback
}

const BROWSER_SAFE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])

/** Browser-displayable full-size image (JPEG/WebP preview). Avoids HEIC originals. */
export async function getAssetDisplay(id: string): Promise<{
  data: Buffer
  contentType: string
  filename: string
} | null> {
  try {
    const preview = await fetch(`${IMMICH_URL}/api/assets/${id}/thumbnail?size=preview`, {
      headers: headers(),
    })
    if (preview.ok) {
      const data = Buffer.from(await preview.arrayBuffer())
      const contentType = preview.headers.get('content-type') || 'image/jpeg'
      return {
        data,
        contentType,
        filename: parseFilename(preview.headers.get('content-disposition') || '', `photo-${id}.jpg`),
      }
    }

    // Fallback: original only if the browser can render it
    const original = await fetch(`${IMMICH_URL}/api/assets/${id}/original`, {
      headers: headers(),
    })
    if (!original.ok) return null
    const contentType = (original.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!BROWSER_SAFE_TYPES.has(contentType)) return null
    const data = Buffer.from(await original.arrayBuffer())
    return {
      data,
      contentType,
      filename: parseFilename(original.headers.get('content-disposition') || '', `photo-${id}`),
    }
  } catch {
    return null
  }
}

/** True original file for download (may be HEIC). Falls back to preview if download denied. */
export async function getAssetOriginal(id: string): Promise<{
  data: Buffer
  contentType: string
  filename: string
  isOriginal: boolean
} | null> {
  try {
    const original = await fetch(`${IMMICH_URL}/api/assets/${id}/original`, {
      headers: headers(),
    })
    if (original.ok) {
      const data = Buffer.from(await original.arrayBuffer())
      const contentType = original.headers.get('content-type') || 'application/octet-stream'
      return {
        data,
        contentType,
        filename: parseFilename(original.headers.get('content-disposition') || '', `photo-${id}`),
        isOriginal: true,
      }
    }

    const preview = await getAssetDisplay(id)
    if (!preview) return null
    return { ...preview, isOriginal: false }
  } catch {
    return null
  }
}

export async function enrichAssets(assets: ImmichAsset[], limit = 12): Promise<ImmichAsset[]> {
  const slice = assets.slice(0, limit)
  const enriched = await Promise.all(
    slice.map(async (a) => {
      if (a.people?.length || a.exifInfo?.city) return a
      const full = await getAssetInfo(a.id)
      return full || a
    })
  )
  return enriched
}
