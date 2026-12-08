import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './textLayer.css'
import { addHighlight, db, HIGHLIGHT_COLORS, saveNote, type HighlightColor, type Paper } from '../db'
import { PdfPage } from './PdfPage'
import { toPageRects } from './geometry'
import { notesToMarkdown } from './exportNotes'

GlobalWorkerOptions.workerSrc = workerUrl

interface Props {
  paper: Paper
  onClose: () => void
}

interface PendingSelection {
  page: number
  text: string
  rects: ReturnType<typeof toPageRects>
  /** Where to show the color picker, relative to the scroll area. */
  x: number
  y: number
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]

export function Reader({ paper, onClose }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [sizes, setSizes] = useState<{ width: number; height: number }[]>([])
  const [error, setError] = useState('')
  const [scale, setScale] = useState(1)
  const [currentPage, setCurrentPage] = useState(1)
  const [pending, setPending] = useState<PendingSelection | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [tab, setTab] = useState<'highlights' | 'notes'>('highlights')
  const scrollRef = useRef<HTMLDivElement>(null)

  const highlights = useLiveQuery(() => db.highlights.where('paperId').equals(paper.id).toArray(), [paper.id]) ?? []
  const sorted = [...highlights].sort((a, b) => a.page - b.page || (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0))
  const note = useLiveQuery(() => db.notes.get(paper.id), [paper.id])
  // A quote just added to the notes, shown right away while the saved copy catches up.
  const [quoted, setQuoted] = useState<{ content: string; at: number } | null>(null)
  const noteContent = quoted && quoted.at >= (note?.updatedAt ?? 0) ? quoted.content : (note?.content ?? '')

  // Load the PDF and measure every page.
  useEffect(() => {
    let task: ReturnType<typeof getDocument> | undefined
    let cancelled = false
    ;(async () => {
      const rec = await db.pdfs.get(paper.id)
      if (!rec) return setError('This paper has no PDF yet. Attach one from the details panel.')
      try {
        task = getDocument({ data: new Uint8Array(await rec.blob.arrayBuffer()) })
        const loaded = await task.promise
        const s: { width: number; height: number }[] = []
        for (let i = 1; i <= loaded.numPages; i++) {
          const vp = (await loaded.getPage(i)).getViewport({ scale: 1 })
          s.push({ width: vp.width, height: vp.height })
        }
        if (cancelled) return
        const avail = (scrollRef.current?.clientWidth ?? 900) - 48
        setScale(Math.min(1.5, Math.max(0.5, Math.round((avail / s[0].width) * 20) / 20)))
        setSizes(s)
        setDoc(loaded)
      } catch {
        setError("This PDF couldn't be opened. It may be damaged or password-protected.")
      }
    })()
    return () => {
      cancelled = true
      task?.destroy()
    }
  }, [paper.id])

  // Track which page is in view.
  const onScroll = () => {
    const area = scrollRef.current
    if (!area) return
    const mid = area.scrollTop + area.clientHeight / 3
    let acc = 16
    for (let i = 0; i < sizes.length; i++) {
      acc += sizes[i].height * scale + 16
      if (acc > mid) return setCurrentPage(i + 1)
    }
  }

  const goToPage = (n: number) => {
    const el = scrollRef.current?.querySelector(`[data-page="${n}"]`)
    el?.scrollIntoView({ block: 'start' })
  }

  const jumpTo = (id: string) => {
    const h = highlights.find((x) => x.id === id)
    if (!h) return
    setActive(id)
    const pageEl = scrollRef.current?.querySelector<HTMLElement>(`[data-page="${h.page}"]`)
    const area = scrollRef.current
    if (pageEl && area) area.scrollTo({ top: pageEl.offsetTop + (h.rects[0]?.y ?? 0) * pageEl.clientHeight - 120, behavior: 'smooth' })
  }

  // When text is selected inside a page, offer highlight colors.
  const onMouseUp = useCallback(() => {
    setTimeout(() => {
      const sel = window.getSelection()
      const text = sel?.toString().replace(/\s+/g, ' ').trim()
      if (!sel || sel.rangeCount === 0 || !text) return setPending(null)
      const range = sel.getRangeAt(0)
      const startEl = (range.startContainer as Element).parentElement ?? (range.startContainer as Element)
      const pageEl = startEl.closest<HTMLElement>('.pdf-page')
      const area = scrollRef.current
      if (!pageEl || !area) return setPending(null)
      const pageBox = pageEl.getBoundingClientRect()
      // Keep only the parts of the selection on the page where it started.
      const client = [...range.getClientRects()].filter(
        (r) => r.top >= pageBox.top - 2 && r.bottom <= pageBox.bottom + 2,
      )
      const rects = toPageRects(client, pageBox)
      if (!rects.length) return setPending(null)
      const last = client[client.length - 1]
      const areaBox = area.getBoundingClientRect()
      setPending({
        page: Number(pageEl.dataset.page),
        text,
        rects,
        x: last.right - areaBox.left + area.scrollLeft,
        y: last.bottom - areaBox.top + area.scrollTop + 6,
      })
    }, 0)
  }, [])

  const createHighlight = async (color: HighlightColor, withComment = false) => {
    if (!pending) return
    const id = await addHighlight({ paperId: paper.id, page: pending.page, rects: pending.rects, text: pending.text, color })
    window.getSelection()?.removeAllRanges()
    setPending(null)
    setTab('highlights')
    setActive(id)
    if (withComment) setTimeout(() => document.getElementById(`comment-${id}`)?.focus(), 50)
  }

  // Keyboard shortcuts: Escape closes the color picker, then the reader.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (pending) setPending(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, onClose])

  const zoom = (dir: 1 | -1) => {
    const i = ZOOMS.findIndex((z) => z >= scale - 0.001)
    const next = dir > 0 ? ZOOMS.find((z) => z > scale + 0.001) : [...ZOOMS].reverse().find((z) => z < scale - 0.001)
    setScale(next ?? ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))])
  }

  const quoteIntoNotes = (text: string, page: number) => {
    const current = noteContent
    const content = `${current}${current && !current.endsWith('\n') ? '\n' : ''}> ${text} (p. ${page})\n\n`
    setQuoted({ content, at: Date.now() })
    saveNote(paper.id, content)
    setTab('notes')
  }

  const exportNotes = () => {
    const md = notesToMarkdown(paper, sorted, noteContent)
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${paper.title.replace(/[^\w\- ]+/g, '').slice(0, 60).trim() || 'notes'} - notes.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="reader">
      <header className="reader-bar">
        <button onClick={onClose}>← Library</button>
        <div className="reader-title" title={paper.title}>
          {paper.title}
        </div>
        {doc && (
          <div className="row">
            <input
              className="page-input"
              aria-label="Page number"
              value={currentPage}
              onChange={(e) => setCurrentPage(Number(e.target.value) || 1)}
              onKeyDown={(e) => e.key === 'Enter' && goToPage(currentPage)}
            />
            <span className="muted">/ {doc.numPages}</span>
            <button onClick={() => zoom(-1)} aria-label="Zoom out">
              −
            </button>
            <span className="muted zoom-label">{Math.round(scale * 100)}%</span>
            <button onClick={() => zoom(1)} aria-label="Zoom in">
              +
            </button>
          </div>
        )}
      </header>

      <div className="reader-body">
        <div className="pdf-scroll" ref={scrollRef} onScroll={onScroll} onMouseUp={onMouseUp}>
          {error && <p className="empty">{error}</p>}
          {!doc && !error && <p className="empty muted">Opening PDF…</p>}
          {doc &&
            sizes.map((size, i) => (
              <PdfPage
                key={i}
                doc={doc}
                pageNumber={i + 1}
                scale={scale}
                baseSize={size}
                highlights={highlights.filter((h) => h.page === i + 1)}
                activeHighlight={active}
                onHighlightClick={(id) => {
                  setTab('highlights')
                  jumpTo(id)
                  setTimeout(() => document.getElementById(`hl-${id}`)?.scrollIntoView({ block: 'nearest' }), 50)
                }}
              />
            ))}
          {pending && (
            <div className="color-picker" style={{ left: pending.x, top: pending.y }} onMouseUp={(e) => e.stopPropagation()}>
              {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                <button
                  key={c}
                  className="swatch"
                  aria-label={`Highlight ${c}`}
                  style={{ background: HIGHLIGHT_COLORS[c] }}
                  onClick={() => createHighlight(c)}
                />
              ))}
              <button className="small-btn" onClick={() => createHighlight('yellow', true)}>
                + Comment
              </button>
            </div>
          )}
        </div>

        <aside className="reader-side">
          <div className="tabs">
            <button className={tab === 'highlights' ? 'tab active' : 'tab'} onClick={() => setTab('highlights')}>
              Highlights ({highlights.length})
            </button>
            <button className={tab === 'notes' ? 'tab active' : 'tab'} onClick={() => setTab('notes')}>
              Notes
            </button>
            <button className="tab export" onClick={exportNotes} title="Download notes and highlights as Markdown">
              Export
            </button>
          </div>

          {tab === 'highlights' ? (
            <div className="side-scroll">
              {sorted.length === 0 && (
                <p className="hint">Select text in the paper, then pick a color to highlight it. You can add a comment to any highlight.</p>
              )}
              {sorted.map((h) => (
                <div
                  key={h.id}
                  id={`hl-${h.id}`}
                  className={h.id === active ? 'hl-card active' : 'hl-card'}
                  onClick={() => jumpTo(h.id)}
                >
                  <div className="hl-card-head">
                    <span className="muted">Page {h.page}</span>
                    <div className="row">
                      {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                        <button
                          key={c}
                          className={h.color === c ? 'swatch tiny on' : 'swatch tiny'}
                          aria-label={`Change color to ${c}`}
                          style={{ background: HIGHLIGHT_COLORS[c] }}
                          onClick={(e) => {
                            e.stopPropagation()
                            db.highlights.update(h.id, { color: c })
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <blockquote style={{ borderColor: HIGHLIGHT_COLORS[h.color] }}>{h.text}</blockquote>
                  <textarea
                    id={`comment-${h.id}`}
                    rows={2}
                    placeholder="Add a comment…"
                    defaultValue={h.comment}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => e.target.value !== h.comment && db.highlights.update(h.id, { comment: e.target.value })}
                  />
                  <div className="row">
                    <button
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        quoteIntoNotes(h.text, h.page)
                      }}
                    >
                      Quote in notes
                    </button>
                    <button
                      className="link-btn danger"
                      onClick={(e) => {
                        e.stopPropagation()
                        db.highlights.delete(h.id)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <NotesEditor key={paper.id} paperId={paper.id} content={noteContent} updatedAt={note?.updatedAt} />
          )}
        </aside>
      </div>
    </div>
  )
}

function NotesEditor({ paperId, content, updatedAt }: { paperId: string; content: string; updatedAt?: number }) {
  // While typing, show the local draft; otherwise show what's saved (which picks up "Quote in notes").
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const dirty = draft !== null
  const value = draft ?? content

  const onChange = (v: string) => {
    setDraft(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      await saveNote(paperId, v)
      setDraft(null)
    }, 600)
  }

  return (
    <div className="notes">
      <textarea
        className="notes-area"
        placeholder="Your notes on this paper: key ideas, methods, how it relates to your work…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="hint">{dirty ? 'Saving…' : updatedAt ? `Saved ${new Date(updatedAt).toLocaleString()}` : 'Notes save automatically.'}</p>
    </div>
  )
}
