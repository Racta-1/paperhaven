import { Suspense, lazy, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, requestPersistentStorage, updatePaper, type Paper } from './db'
import { Sidebar, type View } from './components/Sidebar'
import { AddPaperDialog } from './components/AddPaperDialog'
import { PaperDetail } from './components/PaperDetail'
import { SearchView } from './components/SearchView'

// The PDF reader is large, so it loads only when first opened.
const Reader = lazy(() => import('./reader/Reader').then((m) => ({ default: m.Reader })))

type Sort = 'added' | 'year' | 'title'

const matches = (p: Paper, q: string) =>
  !q ||
  [p.title, p.authors.join(' '), p.venue, p.doi, p.abstract, p.tags.join(' ')]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(q)

export default function App() {
  const [view, setView] = useState<View>({ kind: 'all' })
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('added')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [reading, setReading] = useState<string | null>(null)

  useEffect(() => {
    requestPersistentStorage()
  }, [])

  const papers = useLiveQuery(() => db.papers.toArray(), []) ?? []
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? []
  const projectById = new Map(projects.map((p) => [p.id, p]))

  const inView = papers.filter((p) => {
    switch (view.kind) {
      case 'bookmarked':
        return p.bookmarked
      case 'unfiled':
        return p.projectIds.length === 0
      case 'project':
        return p.projectIds.includes(view.id)
      default:
        return true
    }
  })
  const viewTags = [...new Set(inView.flatMap((p) => p.tags))].sort()
  const allTags = [...new Set(papers.flatMap((p) => p.tags))].sort()
  const q = query.trim().toLowerCase()
  const shown = inView
    .filter((p) => matches(p, q) && (!tagFilter || p.tags.includes(tagFilter)))
    .sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : sort === 'year'
          ? (b.year ?? 0) - (a.year ?? 0)
          : b.addedAt - a.addedAt,
    )
  const selectedPaper = papers.find((p) => p.id === selected)
  const readingPaper = papers.find((p) => p.id === reading)

  const heading =
    view.kind === 'project'
      ? (projectById.get(view.id)?.name ?? 'Project')
      : view.kind === 'bookmarked'
        ? 'Bookmarked'
        : view.kind === 'unfiled'
          ? 'Not in a project'
          : 'All papers'

  return (
    <div className="app">
      <Sidebar
        view={view}
        onView={(v) => {
          setView(v)
          setTagFilter(null)
        }}
      />
      <main className="main" hidden={view.kind !== 'search'}>
        <SearchView onOpenPaper={(id) => setSelected(id)} />
      </main>
      <main className="main" hidden={view.kind === 'search'}>
        <header className="toolbar">
          <h1>{heading}</h1>
          <input
            className="search"
            type="search"
            placeholder="Search title, author, tag, abstract…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="added">Recently added</option>
            <option value="year">Newest year</option>
            <option value="title">Title A–Z</option>
          </select>
          <button className="primary" onClick={() => setAdding(true)}>
            + Add paper
          </button>
        </header>

        {viewTags.length > 0 && (
          <div className="tag-bar">
            {viewTags.map((t) => (
              <button
                key={t}
                className={tagFilter === t ? 'chip on' : 'chip'}
                onClick={() => setTagFilter(tagFilter === t ? null : t)}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        {shown.length === 0 ? (
          <div className="empty">
            {papers.length === 0 ? (
              <>
                <h2>Your library is empty</h2>
                <p>Add a paper by pasting a DOI or arXiv link, or upload PDFs you already have.</p>
                <button className="primary" onClick={() => setAdding(true)}>
                  + Add your first paper
                </button>
              </>
            ) : (
              <p>No papers match here.</p>
            )}
          </div>
        ) : (
          <ul className="paper-list">
            {shown.map((p) => (
              <li
                key={p.id}
                className={p.id === selected ? 'paper selected' : 'paper'}
                onClick={() => setSelected(p.id)}
                onDoubleClick={() => p.hasPdf && setReading(p.id)}
                title={p.hasPdf ? 'Double-click to read' : undefined}
              >
                <button
                  className={p.bookmarked ? 'star on' : 'star'}
                  title={p.bookmarked ? 'Remove bookmark' : 'Bookmark'}
                  onClick={(e) => {
                    e.stopPropagation()
                    updatePaper(p.id, { bookmarked: !p.bookmarked })
                  }}
                >
                  {p.bookmarked ? '★' : '☆'}
                </button>
                <div className="paper-main">
                  <div className="paper-title">{p.title}</div>
                  <div className="muted">
                    {p.authors.slice(0, 4).join(', ')}
                    {p.authors.length > 4 ? ' et al.' : ''}
                    {(p.venue || p.year) && (p.authors.length ? ' — ' : '')}
                    {[p.venue, p.year].filter(Boolean).join(', ')}
                  </div>
                  <div className="paper-meta">
                    {p.projectIds.map((id) => {
                      const proj = projectById.get(id)
                      return proj ? (
                        <span key={id} className="proj-pill">
                          <span className="dot" style={{ background: proj.color }} />
                          {proj.name}
                        </span>
                      ) : null
                    })}
                    {p.tags.map((t) => (
                      <span key={t} className="tag-pill">
                        #{t}
                      </span>
                    ))}
                    {p.hasPdf && <span className="pdf-pill">PDF</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      {selectedPaper && <PaperDetail key={selectedPaper.id} paper={selectedPaper} allTags={allTags} onClose={() => setSelected(null)} onRead={() => setReading(selectedPaper.id)} />}

      {readingPaper && (
        <Suspense fallback={<div className="reader"><p className="empty muted">Opening reader…</p></div>}>
          <Reader paper={readingPaper} onClose={() => setReading(null)} />
        </Suspense>
      )}

      {adding && (
        <AddPaperDialog
          defaultProjectId={view.kind === 'project' ? view.id : undefined}
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false)
            setSelected(id)
          }}
        />
      )}
    </div>
  )
}
