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
