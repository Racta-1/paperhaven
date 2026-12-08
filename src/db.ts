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

class PaperHavenDB extends Dexie {
  projects!: EntityTable<Project, 'id'>
  papers!: EntityTable<Paper, 'id'>
  pdfs!: EntityTable<PdfFile, 'paperId'>

  constructor() {
    super('paperhaven')
    this.version(1).stores({
      projects: 'id, name, createdAt',
      papers: 'id, title, doi, arxivId, *projectIds, *tags, bookmarked, addedAt',
      pdfs: 'paperId',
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
  await db.transaction('rw', db.papers, db.pdfs, async () => {
    await db.pdfs.put({ paperId: id, blob: pdf })
    await db.papers.update(id, { hasPdf: true, pdfName: pdf.name, updatedAt: Date.now() })
  })
}

export async function deletePaper(id: string) {
  await db.transaction('rw', db.papers, db.pdfs, async () => {
    await db.pdfs.delete(id)
    await db.papers.delete(id)
  })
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
