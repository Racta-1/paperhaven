import { useState } from 'react'
import { savePaper } from '../db'
import { lookupPaper, type PaperMeta } from '../lookup'

interface Props {
  defaultProjectId?: string
  onClose: () => void
  onAdded: (id: string) => void
}

const titleFromFile = (name: string) =>
  name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()

export function AddPaperDialog({ defaultProjectId, onClose, onAdded }: Props) {
  const [tab, setTab] = useState<'link' | 'pdf'>('link')
  const [input, setInput] = useState('')
  const [meta, setMeta] = useState<PaperMeta | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const projectIds = defaultProjectId ? [defaultProjectId] : []

  const lookup = async () => {
    setBusy(true)
    setError('')
    setMeta(null)
    try {
      setMeta(await lookupPaper(input))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed.')
    } finally {
      setBusy(false)
    }
  }

  const addFromLink = async (m: PaperMeta) => {
    setBusy(true)
    const id = await savePaper({ ...m, projectIds })
    onAdded(id)
  }

  const addPdfs = async () => {
    setBusy(true)
    let lastId = ''
    for (const f of files) lastId = await savePaper({ title: titleFromFile(f.name), authors: [], projectIds }, f)
    onAdded(lastId)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Add paper">
        <div className="modal-head">
          <h2>Add paper</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="tabs">
          <button className={tab === 'link' ? 'tab active' : 'tab'} onClick={() => setTab('link')}>
            DOI or link
          </button>
          <button className={tab === 'pdf' ? 'tab active' : 'tab'} onClick={() => setTab('pdf')}>
            Upload PDF
          </button>
        </div>

        {tab === 'link' ? (
          <div className="modal-body">
            <label className="field-label">Paste a DOI, a doi.org link, a publisher link containing a DOI, or an arXiv link</label>
            <div className="row">
              <input
                autoFocus
                placeholder="e.g. 10.1109/CVPR.2016.90 or https://arxiv.org/abs/1706.03762"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && input.trim() && lookup()}
              />
              <button className="primary" disabled={!input.trim() || busy} onClick={lookup}>
                {busy && !meta ? 'Looking up…' : 'Look up'}
              </button>
            </div>
            {error && <p className="error">{error}</p>}
            {meta && (
              <div className="preview">
                <strong>{meta.title}</strong>
                <div className="muted">
                  {meta.authors.slice(0, 6).join(', ')}
                  {meta.authors.length > 6 ? ' et al.' : ''}
                </div>
                <div className="muted">{[meta.venue, meta.year].filter(Boolean).join(' · ')}</div>
                <div className="modal-actions">
                  <button className="primary" disabled={busy} onClick={() => addFromLink(meta)}>
                    Add to library
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="modal-body">
            <label
              className="dropzone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                setFiles([...e.dataTransfer.files].filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)))
              }}
            >
              <input
                type="file"
                accept="application/pdf,.pdf"
                multiple
                hidden
                onChange={(e) => setFiles([...(e.target.files ?? [])])}
              />
              {files.length ? (
                <span>
                  {files.length} PDF{files.length > 1 ? 's' : ''} selected: {files.map((f) => f.name).join(', ')}
                </span>
              ) : (
                <span>Drop PDFs here or click to choose</span>
              )}
            </label>
            <p className="hint">You can fill in authors, year and the DOI afterwards from the paper's details panel.</p>
            <div className="modal-actions">
              <button className="primary" disabled={!files.length || busy} onClick={addPdfs}>
                Add {files.length || ''} to library
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
