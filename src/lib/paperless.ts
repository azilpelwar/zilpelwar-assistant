const PAPERLESS_URL = process.env.PAPERLESS_URL!
const PAPERLESS_TOKEN = process.env.PAPERLESS_API_KEY!

const headers = () => ({
  Authorization: `Token ${PAPERLESS_TOKEN}`,
  'Content-Type': 'application/json',
})

export interface PaperlessDoc {
  id: number
  title: string
  content: string
  tags: number[]
  document_type: number | null
  correspondent: number | null
  created: string
  mime_type: string
}

export interface DocCatalogue {
  id: number
  title: string
}

// Get bot-config tag ID to exclude system docs
let botConfigTagId: number | null | undefined

async function getBotConfigTagId(): Promise<number | null> {
  if (botConfigTagId !== undefined) return botConfigTagId
  try {
    const r = await fetch(`${PAPERLESS_URL}/api/tags/?name=bot-config`, {
      headers: headers(),
    })
    const data = await r.json()
    const results: { name: string; id: number }[] = data.results || []
    const found = results.find(t => t.name === 'bot-config')
    const id = found ? found.id : null
    botConfigTagId = id
    return id
  } catch {
    return null
  }
}

export async function getDocumentCatalogue(): Promise<DocCatalogue[]> {
  const botId = await getBotConfigTagId()
  try {
    const r = await fetch(`${PAPERLESS_URL}/api/documents/?page_size=50&ordering=title`, {
      headers: headers(),
    })
    const data = await r.json()
    const docs: PaperlessDoc[] = data.results || []
    return docs
      .filter(d => !botId || !d.tags.includes(botId))
      .filter(d => d.mime_type !== 'text/plain')
      .map(d => ({ id: d.id, title: d.title }))
  } catch {
    return []
  }
}

export async function getDocumentContent(id: number): Promise<string> {
  try {
    const r = await fetch(`${PAPERLESS_URL}/api/documents/${id}/`, {
      headers: headers(),
    })
    const data = await r.json()
    return data.content || ''
  } catch {
    return ''
  }
}

export async function getDocumentPreview(id: number): Promise<{ data: Buffer; contentType: string } | null> {
  try {
    const r = await fetch(`${PAPERLESS_URL}/api/documents/${id}/preview/`, {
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
