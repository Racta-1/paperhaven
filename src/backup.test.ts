import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, savePaper, createProject, addHighlight, saveNote } from './db'
import { createBackup, parseBackup, restoreBackup } from './backup'

describe('backup and restore', () => {
  it('round-trips the whole library and never overwrites existing items', async () => {
    const proj = await createProject('Thesis')
    const pdfBytes = new Uint8Array(70_000).map((_, i) => i % 251)
    const id = await savePaper(
      { title: 'Semantic entropy', authors: ['A'], projectIds: [proj], tags: ['uq'] },
      new File([pdfBytes], 'se.pdf', { type: 'application/pdf' }),
    )
    const other = await savePaper({ title: 'No PDF', authors: [], projectIds: [] })
    await addHighlight({ paperId: id, page: 2, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }], text: 'meaning', color: 'green' })
    await saveNote(id, 'Great paper')

    const blob = await createBackup()
    const backup = parseBackup(await blob.text())
    expect(backup.papers).toHaveLength(2)
    expect(backup.pdfs).toHaveLength(1)

    // Restoring into the same library adds nothing.
    expect(await restoreBackup(backup)).toMatchObject({ papers: 0, pdfs: 0, skipped: 3 })

    // Restoring into an empty library brings everything back, byte for byte.
    await db.delete()
    await db.open()
    await db.papers.add({ ...backup.papers.find((p) => p.id === other)!, title: 'Edited here' })
    const summary = await restoreBackup(backup)
    expect(summary).toEqual({ projects: 1, papers: 1, pdfs: 1, highlights: 1, notes: 1, skipped: 1 })
    expect((await db.papers.get(other))?.title).toBe('Edited here')
    const restored = await db.pdfs.get(id)
    expect(new Uint8Array(await restored!.blob.arrayBuffer())).toEqual(pdfBytes)
    expect((await db.notes.get(id))?.content).toBe('Great paper')
    expect((await db.highlights.where('paperId').equals(id).first())?.text).toBe('meaning')
    expect((await db.papers.get(id))?.projectIds).toEqual([proj])
  })

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('{"hello":1}')).toThrow("isn't a PaperHaven backup")
    expect(() => parseBackup('not json')).toThrow("isn't a PaperHaven backup")
    expect(() => parseBackup('{"format":"paperhaven-backup","version":99}')).toThrow('newer version')
  })
})
