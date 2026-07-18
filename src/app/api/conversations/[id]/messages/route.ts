import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest } from 'next/server'
import { getDb } from '@/lib/db'

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const db = getDb()

  // Verify conversation belongs to user
  const conv = db.prepare(`
    SELECT id FROM conversations WHERE id = ? AND user_email = ?
  `).get(params.id, session.user.email)

  if (!conv) {
    return Response.json({ error: 'Not found' }, { status: 404 })
  }

  const messages = db.prepare(`
    SELECT id, role, content, sources, created_at
    FROM messages
    WHERE conversation_id = ?
    ORDER BY created_at ASC
  `).all(params.id)

  return Response.json(messages)
}
