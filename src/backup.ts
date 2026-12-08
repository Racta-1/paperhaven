import { db, type Highlight, type Note, type Paper, type Project } from './db'

export const BACKUP_FORMAT = 'paperhaven-backup'
export const BACKUP_VERSION = 1

interface BackupPdf {
  paperId: string
  type: string
  /** Base64-encoded file. */
  data: string
}

export interface Backup {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  projects: Project[]
  papers: Paper[]
  highlights: Highlight[]
  notes: Note[]
  pdfs: BackupPdf[]
}

export interface RestoreSummary {
  projects: number
  papers: number
  pdfs: number
  highlights: number
  notes: number
  skipped: number
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let out = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) out += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(out)
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * The whole library as one JSON file. PDFs are written one at a time into the Blob
 * so a large library never has to sit in memory as a single string.
 */
export async function createBackup(onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const [projects, papers, highlights, notes] = await Promise.all([
    db.projects.toArray(),
    db.papers.toArray(),
    db.highlights.toArray(),
    db.notes.toArray(),
  ])
  const head = JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    projects,
    papers,
    highlights,
    notes,
  })
  const parts: BlobPart[] = [head.slice(0, -1), ',"pdfs":[']
  const ids = papers.filter((p) => p.hasPdf).map((p) => p.id)
  let first = true
  for (let i = 0; i < ids.length; i++) {
    const rec = await db.pdfs.get(ids[i])
    if (rec) {
      const entry: BackupPdf = { paperId: rec.paperId, type: rec.blob.type || 'application/pdf', data: await blobToBase64(rec.blob) }
      parts.push(first ? '' : ',', JSON.stringify(entry))
      first = false
    }
    onProgress?.(i + 1, ids.length)
  }
  parts.push(']}')
  return new Blob(parts, { type: 'application/json' })
}

export function parseBackup(text: string): Backup {
  let data: Backup
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't a PaperHaven backup.")
  }
  if (data?.format !== BACKUP_FORMAT) throw new Error("This file isn't a PaperHaven backup.")
  if (data.version > BACKUP_VERSION) throw new Error('This backup was made by a newer version of PaperHaven. Please update first.')
  return { ...data, projects: data.projects ?? [], papers: data.papers ?? [], highlights: data.highlights ?? [], notes: data.notes ?? [], pdfs: data.pdfs ?? [] }
}

/**
 * Add a backup to the current library. Nothing already here is deleted or overwritten:
 * items that already exist (same id) are kept as they are, and the rest are added.
 */
export async function restoreBackup(backup: Backup): Promise<RestoreSummary> {
  const summary: RestoreSummary = { projects: 0, papers: 0, pdfs: 0, highlights: 0, notes: 0, skipped: 0 }
  await db.transaction('rw', [db.projects, db.papers, db.pdfs, db.highlights, db.notes], async () => {
    const missing = async <T extends { id?: string; paperId?: string }>(
      table: { bulkGet: (keys: string[]) => Promise<(unknown | undefined)[]> },
      items: T[],
      key: (t: T) => string,
    ) => {
      const existing = await table.bulkGet(items.map(key))
      summary.skipped += existing.filter(Boolean).length
      return items.filter((_, i) => !existing[i])
    }

    const projects = await missing(db.projects, backup.projects, (p) => p.id)
    await db.projects.bulkAdd(projects)
    summary.projects = projects.length

    const papers = await missing(db.papers, backup.papers, (p) => p.id)
    const newPaperIds = new Set(papers.map((p) => p.id))
    await db.papers.bulkAdd(papers)
    summary.papers = papers.length

    // PDFs, highlights and notes only come along with papers that were added.
    const pdfs = backup.pdfs.filter((f) => newPaperIds.has(f.paperId))
    await db.pdfs.bulkAdd(pdfs.map((f) => ({ paperId: f.paperId, blob: base64ToBlob(f.data, f.type) })))
    summary.pdfs = pdfs.length

    const highlights = backup.highlights.filter((h) => newPaperIds.has(h.paperId))
    await db.highlights.bulkAdd(highlights)
    summary.highlights = highlights.length

    const notes = backup.notes.filter((n) => newPaperIds.has(n.paperId))
    await db.notes.bulkAdd(notes)
    summary.notes = notes.length
  })
  return summary
}

export const backupFileName = () => `PaperHaven backup ${new Date().toISOString().slice(0, 10)}.json`
