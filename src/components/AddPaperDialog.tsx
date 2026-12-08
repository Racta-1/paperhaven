import { useState } from 'react'
import { db, savePaper } from '../db'
import { extractIdentifiers, lookupId, lookupPaper, type PaperMeta, type ParsedId } from '../lookup'
import { normalizeDoi } from '../search'

type BulkStatus = 'waiting' | 'adding' | 'added' | 'exists' | 'failed'
interface BulkItem {
  id: ParsedId
  status: BulkStatus
  title?: string
  error?: string
}

const BULK_LABEL: Record<BulkStatus, string> = {
  waiting: 'Waiting',
  adding: 'Looking up…',
  added: '✓ Added',
  exists: 'Already in library',
  failed: 'Not found',
}

async function findExisting(m: PaperMeta) {
  const doi = normalizeDoi(m.doi)
  const papers = await db.papers.toArray()
  return papers.find(
    (p) => (doi && normalizeDoi(p.doi) === doi) || (m.arxivId && p.arxivId?.toLowerCase() === m.arxivId.toLowerCase()),
  )
}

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
  const [bulk, setBulk] = useState<BulkItem[] | null>(null)
  const projectIds = defaultProjectId ? [defaultProjectId] : []
  const found = extractIdentifiers(input)

  const addAll = async (ids: ParsedId[]) => {
    setBusy(true)
    setError('')
    setMeta(null)
    const items: BulkItem[] = ids.map((id) => ({ id, status: 'waiting' }))
    const update = (i: number, patch: Partial<BulkItem>) => {
      items[i] = { ...items[i], ...patch }
      setBulk([...items])
    }
    setBulk([...items])
    let next = 0
    const worker = async () => {
      while (next < items.length) {
        const i = next++
        update(i, { status: 'adding' })
        try {
          const m = await lookupId(items[i].id)
          const existing = await findExisting(m)
          if (existing) {
            if (defaultProjectId && !existing.projectIds.includes(defaultProjectId))
              await db.papers.update(existing.id, { projectIds: [...existing.projectIds, defaultProjectId] })
            update(i, { status: 'exists', title: existing.title })
          } else {
            await savePaper({ ...m, projectIds })
            update(i, { status: 'added', title: m.title })
          }
        } catch (e) {
          update(i, { status: 'failed', error: e instanceof Error ? e.message : 'Lookup failed.' })
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
    setBusy(false)
  }

  const submitLink = () => {
    if (found.length > 1) addAll(found)
    else if (input.trim()) lookup()
  }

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
            <label className="field-label">
              Paste one or more DOIs, doi.org or publisher links, or arXiv links. Separate them with commas, spaces or new
              lines. You can also paste a whole reading list.
            </label>
            <textarea
              autoFocus
              rows={4}
              placeholder={'e.g. 10.1109/CVPR.2016.90, https://arxiv.org/abs/1706.03762'}
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setBulk(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitLink()
              }}
            />
            <div className="row space-between">
              <span className="hint">
                {found.length > 1 ? `${found.length} papers found in what you pasted.` : found.length === 1 ? '1 paper found.' : ''}
              </span>
              <button className="primary" disabled={!input.trim() || busy} onClick={submitLink}>
                {busy ? 'Working…' : found.length > 1 ? `Add all ${found.length}` : 'Look up'}
              </button>
            </div>
            {bulk && (
              <ul className="bulk-list">
                {bulk.map((b) => (
                  <li key={b.id.kind + b.id.value} className={`bulk ${b.status}`}>
                    <span className="bulk-title">{b.title ?? (b.id.kind === 'arxiv' ? `arXiv:${b.id.value}` : b.id.value)}</span>
                    <span className="bulk-status" title={b.error}>
                      {BULK_LABEL[b.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {bulk && !busy && (
              <div className="modal-actions">
                <span className="hint">
                  {bulk.filter((b) => b.status === 'added').length} added
                  {bulk.some((b) => b.status === 'exists') ? `, ${bulk.filter((b) => b.status === 'exists').length} already in library` : ''}
                  {bulk.some((b) => b.status === 'failed') ? `, ${bulk.filter((b) => b.status === 'failed').length} not found` : ''}
                </span>
                <button className="primary" onClick={onClose}>
                  Done
                </button>
              </div>
            )}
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
