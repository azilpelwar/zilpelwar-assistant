import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'
import { getAssetDisplay, getAssetOriginal } from '@/lib/immich'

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

  const download = req.nextUrl.searchParams.get('download') === '1'
  // Display must be browser-safe (JPEG preview). Download gets the true original (often HEIC).
  const file = download ? await getAssetOriginal(id) : await getAssetDisplay(id)
  if (!file) return new Response('Not found', { status: 404 })

  const headers: Record<string, string> = {
    'Content-Type': file.contentType,
    'Cache-Control': 'private, max-age=3600',
  }
  if (download) {
    headers['Content-Disposition'] = `attachment; filename="${file.filename.replace(/"/g, '')}"`
  }

  return new Response(new Uint8Array(file.data), { headers })
}
