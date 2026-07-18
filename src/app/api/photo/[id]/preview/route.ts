import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'
import { getAssetThumbnail } from '@/lib/immich'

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

  const preview = await getAssetThumbnail(id)
  if (!preview) return new Response('Not found', { status: 404 })

  return new Response(new Uint8Array(preview.data), {
    headers: {
      'Content-Type': preview.contentType,
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
