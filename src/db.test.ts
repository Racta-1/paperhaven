import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, createProject, deleteProject, savePaper, deletePaper } from './db'

describe('library storage', () => {
  it('keeps papers when their project is deleted', async () => {
    const proj = await createProject('Thesis')
    const id = await savePaper({ title: 'A', authors: [], projectIds: [proj] }, new File(['%PDF'], 'a.pdf'))
    expect(await db.papers.where('projectIds').equals(proj).count()).toBe(1)
    expect(await db.pdfs.get(id)).toBeTruthy()
    await deleteProject(proj)
    expect((await db.papers.get(id))?.projectIds).toEqual([])
    await deletePaper(id)
    expect(await db.pdfs.get(id)).toBeUndefined()
  })
})

describe('highlights and notes', () => {
  it('are removed with their paper, and highlights reset when the PDF is replaced', async () => {
    const { addHighlight, saveNote, attachPdf } = await import('./db')
    const id = await savePaper({ title: 'B', authors: [], projectIds: [] }, new File(['%PDF'], 'b.pdf'))
    await addHighlight({ paperId: id, page: 1, rects: [{ x: 0, y: 0, w: 0.5, h: 0.1 }], text: 'hi', color: 'yellow' })
    await saveNote(id, 'my notes')
    await attachPdf(id, new File(['%PDF-2'], 'b2.pdf'))
    expect(await db.highlights.where('paperId').equals(id).count()).toBe(0)
    expect((await db.notes.get(id))?.content).toBe('my notes')
    await addHighlight({ paperId: id, page: 2, rects: [], text: 'x', color: 'blue' })
    await deletePaper(id)
    expect(await db.highlights.where('paperId').equals(id).count()).toBe(0)
    expect(await db.notes.get(id)).toBeUndefined()
  })
})
