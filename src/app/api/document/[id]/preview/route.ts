import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'
import { getDocumentPreview } from '@/lib/paperless'

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return new Response('Unauthorized', { status: 401 })
  }

  const id = parseInt(params.id)
  if (isNaN(id)) return new Response('Invalid id', { status: 400 })

  const preview = await getDocumentPreview(id)
  if (!preview) return new Response('Not found', { status: 404 })

  return new Response(new Uint8Array(preview.data), {
    headers: {
      'Content-Type': preview.contentType,
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
