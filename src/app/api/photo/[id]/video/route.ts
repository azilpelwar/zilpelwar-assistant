import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'

const IMMICH_URL = process.env.IMMICH_URL!
const IMMICH_API_KEY = process.env.IMMICH_API_KEY!

/** Stream Immich video playback (supports Range for seeking). */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return new Response('Unauthorized', { status: 401 })
  }

  const id = params.id?.trim()
  if (!id) return new Response('Invalid id', { status: 400 })

  const upstreamHeaders: Record<string, string> = {
    'x-api-key': IMMICH_API_KEY,
  }
  const range = req.headers.get('range')
  if (range) upstreamHeaders['Range'] = range

  const upstream = await fetch(`${IMMICH_URL}/api/assets/${id}/video/playback`, {
    headers: upstreamHeaders,
  })

  if (!upstream.ok && upstream.status !== 206) {
    return new Response('Not found', { status: upstream.status === 404 ? 404 : 502 })
  }

  const headers = new Headers()
  const passThrough = [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'cache-control',
  ]
  for (const key of passThrough) {
    const value = upstream.headers.get(key)
    if (value) headers.set(key, value)
  }
  if (!headers.has('content-type')) {
    headers.set('Content-Type', 'video/mp4')
  }
  if (!headers.has('cache-control')) {
    headers.set('Cache-Control', 'private, max-age=3600')
  }
  if (!headers.has('accept-ranges')) {
    headers.set('Accept-Ranges', 'bytes')
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  })
}
