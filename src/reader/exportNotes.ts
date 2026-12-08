import type { Highlight, Paper } from '../db'

/** Notes and highlights for one paper as a Markdown document. */
export function notesToMarkdown(paper: Paper, highlights: Highlight[], notes: string): string {
  const lines: string[] = [`# ${paper.title}`, '']
  const meta = [paper.authors.join(', '), [paper.venue, paper.year].filter(Boolean).join(', ')].filter(Boolean)
  if (meta.length) lines.push(meta.join(' — '), '')
  if (paper.doi) lines.push(`DOI: [${paper.doi}](https://doi.org/${paper.doi})`, '')
  if (paper.tags.length) lines.push(`Tags: ${paper.tags.map((t) => `#${t}`).join(' ')}`, '')
  lines.push('## Notes', '', notes.trim() || '_No notes yet._', '')
  lines.push('## Highlights', '')
  if (!highlights.length) lines.push('_No highlights yet._', '')
  for (const h of highlights) {
    lines.push(`> ${h.text}`, `>`, `> — page ${h.page}, ${h.color}`, '')
    if (h.comment.trim()) lines.push(h.comment.trim(), '')
  }
  return lines.join('\n')
}
