import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'
import { getAssetInfo, getAssetShareUrl } from '@/lib/immich'

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return new Response('Unauthorized', { status: 401 })
  }

  const id = params.id?.trim()
  if (!id) return new Response('Invalid id', { status: 400 })

  const info = await getAssetInfo(id)
  if (!info) return new Response('Not found', { status: 404 })

  return Response.json({
    id: info.id,
    type: info.type,
    duration: info.duration || null,
    localDateTime: info.localDateTime,
    people: (info.people || []).map(p => ({ id: p.id, name: p.name })),
    exifInfo: info.exifInfo || null,
    shareUrl: getAssetShareUrl(info.id),
  })
}
