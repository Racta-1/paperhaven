import { expect, it } from 'vitest'
import { notesToMarkdown } from './exportNotes'
import type { Paper } from '../db'

it('exports notes and highlights as Markdown', () => {
  const paper = { title: 'Semantic Entropy', authors: ['S. Farquhar'], venue: 'Nature', year: 2024, doi: '10.1038/x', tags: ['uq'] } as Paper
  const md = notesToMarkdown(
    paper,
    [{ id: '1', paperId: 'p', page: 3, rects: [], text: 'Entropy over meanings', color: 'green', comment: 'Core idea', createdAt: 0 }],
    'Great paper.',
  )
  expect(md).toContain('# Semantic Entropy')
  expect(md).toContain('S. Farquhar — Nature, 2024')
  expect(md).toContain('DOI: [10.1038/x](https://doi.org/10.1038/x)')
  expect(md).toContain('Great paper.')
  expect(md).toContain('> Entropy over meanings\n>\n> — page 3, green\n\nCore idea')
})
