import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, updatePaper, deletePaper, attachPdf, openPdf, type Paper } from '../db'
import { arxivPdfUrl, lookupPaper } from '../lookup'
import { isDesktop, openExternal } from '../platform'
import { downloadPdf } from '../search'
import { TagEditor } from './TagEditor'

interface Props {
  paper: Paper
  allTags: string[]
  onClose: () => void
  onRead: () => void
}

function EditableText({
  value,
  placeholder,
  multiline,
  onSave,
}: {
  value: string
  placeholder: string
  multiline?: boolean
  onSave: (v: string) => void
}) {
  const props = {
    defaultValue: value,
    placeholder,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.target.value !== value) onSave(e.target.value)
    },
  }
  return multiline ? <textarea rows={5} {...props} /> : <input {...props} />
}

export function PaperDetail({ paper, allTags, onClose, onRead }: Props) {
  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), []) ?? []
  const [status, setStatus] = useState('')
  const [dragging, setDragging] = useState(false)
  const highlightCount = useLiveQuery(() => db.highlights.where('paperId').equals(paper.id).count(), [paper.id]) ?? 0
  const hasNotes = !!useLiveQuery(() => db.notes.get(paper.id), [paper.id])?.content.trim()

  const replacePdf = async (f: File) => {
    if (
      highlightCount > 0 &&
      !confirm(`Replacing the PDF removes this paper's ${highlightCount} highlight(s), because they point at the old file. Your notes are kept. Continue?`)
    )
      return
    await attachPdf(paper.id, f)
    setStatus('PDF attached.')
  }
  const set = (changes: Partial<Paper>) => updatePaper(paper.id, changes)

  const fillFromDoi = async () => {
    const id = paper.doi || (paper.arxivId ? `arXiv:${paper.arxivId}` : '')
    if (!id) return
    setStatus('Looking up…')
    try {
      const m = await lookupPaper(id)
      await set({ ...m, title: m.title || paper.title })
      setStatus('Details updated.')
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Lookup failed.')
    }
  }

  return (
    <aside
      className={dragging ? 'detail dragging' : 'detail'}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={async (e) => {
        e.preventDefault()
        setDragging(false)
        const f = [...e.dataTransfer.files].find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name))
        if (f) await replacePdf(f)
        else setStatus('Only PDF files can be attached.')
      }}
    >
      {dragging && <div className="drop-overlay">Drop the PDF to attach it to this paper</div>}
      <div className="detail-head">
        <button
          className={paper.bookmarked ? 'star on' : 'star'}
          title={paper.bookmarked ? 'Remove bookmark' : 'Bookmark'}
          onClick={() => set({ bookmarked: !paper.bookmarked })}
        >
          {paper.bookmarked ? '★' : '☆'}
        </button>
        <button className="icon" onClick={onClose} aria-label="Close details">
          ×
        </button>
      </div>

      <label className="field-label">Title</label>
      <EditableText value={paper.title} placeholder="Title" multiline onSave={(title) => set({ title })} />

      <label className="field-label">Authors (comma separated)</label>
      <EditableText
        value={paper.authors.join(', ')}
        placeholder="Ada Lovelace, Alan Turing"
        onSave={(v) => set({ authors: v.split(',').map((s) => s.trim()).filter(Boolean) })}
      />

      <div className="two-col">
        <div>
          <label className="field-label">Year</label>
          <EditableText
            value={paper.year?.toString() ?? ''}
            placeholder="2024"
            onSave={(v) => set({ year: v ? Number(v) || undefined : undefined })}
          />
        </div>
        <div>
          <label className="field-label">Journal / venue</label>
          <EditableText value={paper.venue ?? ''} placeholder="IEEE Trans. …" onSave={(venue) => set({ venue })} />
        </div>
      </div>

      <label className="field-label">DOI</label>
      <div className="row">
        <EditableText value={paper.doi ?? ''} placeholder="10.xxxx/…" onSave={(doi) => set({ doi: doi.trim() || undefined })} />
        <button disabled={!paper.doi && !paper.arxivId} onClick={fillFromDoi} title="Fill in details from the DOI">
          Fill details
        </button>
      </div>
      {status && <p className="hint">{status}</p>}

      <label className="field-label">Projects</label>
      <div className="chips">
        {projects.length === 0 && <span className="hint">No projects yet.</span>}
        {projects.map((p) => {
          const on = paper.projectIds.includes(p.id)
          return (
            <button
              key={p.id}
              className={on ? 'chip on' : 'chip'}
              style={on ? { background: p.color, borderColor: p.color } : undefined}
              onClick={() =>
                set({ projectIds: on ? paper.projectIds.filter((x) => x !== p.id) : [...paper.projectIds, p.id] })
              }
            >
              {on ? '✓ ' : ''}
              {p.name}
            </button>
          )
        })}
      </div>

      <label className="field-label">Tags</label>
      <TagEditor tags={paper.tags} suggestions={allTags} onChange={(tags) => set({ tags })} />

      <label className="field-label">PDF</label>
      <div className="row wrap">
        {paper.hasPdf && (
          <>
            <button className="primary" onClick={onRead}>
              Read &amp; highlight
            </button>
            {!isDesktop && (
              <button onClick={() => openPdf(paper.id)} title="Open in your browser's own PDF viewer">
                Open in new tab
              </button>
            )}
          </>
        )}
        <label className="button">
          {paper.hasPdf ? 'Replace PDF' : 'Attach PDF'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => e.target.files?.[0] && replacePdf(e.target.files[0])}
          />
        </label>
        {paper.arxivId && !paper.hasPdf && (
          <button
            onClick={async () => {
              setStatus('Downloading PDF from arXiv…')
              const f = await downloadPdf(arxivPdfUrl(paper.arxivId!), paper.title)
              if (f) {
                await attachPdf(paper.id, f)
                setStatus('PDF attached.')
              } else {
                openExternal(arxivPdfUrl(paper.arxivId!))
                setStatus("Couldn't download it here, so it opened in a new tab. Save it, then drag it onto this panel.")
              }
            }}
          >
            Get free PDF from arXiv
          </button>
        )}
        {paper.url && (
          <a className="button" href={paper.url} target="_blank" rel="noreferrer">
            Publisher page
          </a>
        )}
      </div>
      <p className="hint">
        {paper.hasPdf
          ? `${paper.pdfName} · ${highlightCount} highlight${highlightCount === 1 ? '' : 's'}${hasNotes ? ' · has notes' : ''}`
          : 'Tip: drag a PDF file anywhere onto this panel to attach it.'}
      </p>

      <label className="field-label">Abstract</label>
      <EditableText value={paper.abstract ?? ''} placeholder="Abstract" multiline onSave={(abstract) => set({ abstract })} />

      <div className="danger-zone">
        <button
          className="danger"
          onClick={async () => {
            if (confirm('Delete this paper and its PDF from your library?')) {
              await deletePaper(paper.id)
              onClose()
            }
          }}
        >
          Delete paper
        </button>
      </div>
    </aside>
  )
}
