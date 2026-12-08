import Dexie, { type EntityTable } from 'dexie'

export interface Project {
  id: string
  name: string
  color: string
  createdAt: number
}

export interface Paper {
  id: string
  title: string
  authors: string[]
  year?: number
  venue?: string
  doi?: string
  arxivId?: string
  url?: string
  abstract?: string
  projectIds: string[]
  tags: string[]
  bookmarked: boolean
  hasPdf: boolean
  pdfName?: string
  addedAt: number
  updatedAt: number
}

export interface PdfFile {
  paperId: string
  blob: Blob
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const HIGHLIGHT_COLORS = {
  yellow: '#fde047',
  green: '#86efac',
  blue: '#93c5fd',
  pink: '#f9a8d4',
} as const
export type HighlightColor = keyof typeof HIGHLIGHT_COLORS

export interface Highlight {
  id: string
  paperId: string
  /** 1-based page number. */
  page: number
  /** Positions as fractions (0–1) of the page width and height, so they survive zooming. */
  rects: Rect[]
  text: string
  color: HighlightColor
  comment: string
  createdAt: number
}

export interface Note {
  paperId: string
  content: string
  updatedAt: number
}

class PaperHavenDB extends Dexie {
  projects!: EntityTable<Project, 'id'>
  papers!: EntityTable<Paper, 'id'>
  pdfs!: EntityTable<PdfFile, 'paperId'>
  highlights!: EntityTable<Highlight, 'id'>
  notes!: EntityTable<Note, 'paperId'>

  constructor() {
    super('paperhaven')
    this.version(1).stores({
      projects: 'id, name, createdAt',
      papers: 'id, title, doi, arxivId, *projectIds, *tags, bookmarked, addedAt',
      pdfs: 'paperId',
    })
    this.version(2).stores({
      highlights: 'id, paperId, [paperId+page]',
      notes: 'paperId',
    })
  }
}

export const db = new PaperHavenDB()

export const newId = () => crypto.randomUUID()

export const PROJECT_COLORS = ['#4f46e5', '#0891b2', '#16a34a', '#ca8a04', '#dc2626', '#c026d3', '#64748b']

export async function createProject(name: string): Promise<string> {
  const count = await db.projects.count()
  const id = newId()
  await db.projects.add({ id, name, color: PROJECT_COLORS[count % PROJECT_COLORS.length], createdAt: Date.now() })
  return id
}

export async function deleteProject(id: string) {
  await db.transaction('rw', db.projects, db.papers, async () => {
    await db.papers.where('projectIds').equals(id).modify((p) => {
      p.projectIds = p.projectIds.filter((x) => x !== id)
    })
    await db.projects.delete(id)
  })
}

export async function savePaper(
  data: Omit<Paper, 'id' | 'addedAt' | 'updatedAt' | 'hasPdf' | 'bookmarked' | 'tags'> &
    Partial<Pick<Paper, 'tags' | 'bookmarked'>>,
  pdf?: File,
): Promise<string> {
  const id = newId()
  const now = Date.now()
  await db.transaction('rw', db.papers, db.pdfs, async () => {
    await db.papers.add({
      tags: [],
      bookmarked: false,
      ...data,
      id,
      hasPdf: !!pdf,
      pdfName: pdf?.name,
      addedAt: now,
      updatedAt: now,
    })
    if (pdf) await db.pdfs.add({ paperId: id, blob: pdf })
  })
  return id
}

export async function updatePaper(id: string, changes: Partial<Paper>) {
  await db.papers.update(id, { ...changes, updatedAt: Date.now() })
}

export async function attachPdf(id: string, pdf: File) {
  await db.transaction('rw', [db.papers, db.pdfs, db.highlights], async () => {
    // Highlights point at positions in the old file, so they can't carry over.
    await db.highlights.where('paperId').equals(id).delete()
    await db.pdfs.put({ paperId: id, blob: pdf })
    await db.papers.update(id, { hasPdf: true, pdfName: pdf.name, updatedAt: Date.now() })
  })
}

export async function deletePaper(id: string) {
  await db.transaction('rw', [db.papers, db.pdfs, db.highlights, db.notes], async () => {
    await db.pdfs.delete(id)
    await db.highlights.where('paperId').equals(id).delete()
    await db.notes.delete(id)
    await db.papers.delete(id)
  })
}

export async function addHighlight(h: Omit<Highlight, 'id' | 'createdAt' | 'comment'> & { comment?: string }) {
  const id = newId()
  await db.highlights.add({ comment: '', ...h, id, createdAt: Date.now() })
  return id
}

export async function saveNote(paperId: string, content: string) {
  await db.notes.put({ paperId, content, updatedAt: Date.now() })
}

export async function openPdf(id: string) {
  const rec = await db.pdfs.get(id)
  if (!rec) return
  const url = URL.createObjectURL(rec.blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    /* not supported */
  }
}
