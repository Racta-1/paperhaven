import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { attachPdf, db, savePaper } from '../db'
import { isDesktop, openExternal } from '../platform'
import {
  SOURCES,
  downloadPdf,
  mergeResults,
  normalizeDoi,
  normalizeTitle,
  searchSource,
  type SearchFilters,
  type SearchResult,
  type SourceId,
  type SourcePage,
} from '../search'

interface SourceState {
  results: SearchResult[]
  next?: string
  total?: number
  loading: boolean
  error?: string
}

interface Props {
  onOpenPaper: (id: string) => void
}

const SOURCE_LABEL = Object.fromEntries(SOURCES.map((s) => [s.id, s.label])) as Record<SourceId, string>

export function SearchView({ onOpenPaper }: Props) {
  const [query, setQuery] = useState('')
  const [lastQuery, setLastQuery] = useState('')
  const [enabled, setEnabled] = useState<Record<SourceId, boolean>>({
    openalex: true,
    crossref: true,
    arxiv: true,
    pubmed: true,
    s2: true,
  })
  const [filters, setFilters] = useState<SearchFilters>({ openAccessOnly: false, sort: 'relevance' })
  const [state, setState] = useState<Partial<Record<SourceId, SourceState>>>({})
  const [target, setTarget] = useState<string>('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [rowStatus, setRowStatus] = useState<Record<string, string>>({})

  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), []) ?? []
  const library = useLiveQuery(() => db.papers.toArray(), []) ?? []

  const libIndex = new Map<string, string>()
  for (const p of library) {
    const doi = normalizeDoi(p.doi)
    if (doi) libIndex.set(doi, p.id)
    if (p.arxivId) libIndex.set(`arxiv:${p.arxivId.toLowerCase()}`, p.id)
    libIndex.set(`t:${normalizeTitle(p.title)}`, p.id)
  }
  const inLibrary = (r: SearchResult) =>
    (r.doi && libIndex.get(r.doi)) ||
    (r.arxivId && libIndex.get(`arxiv:${r.arxivId.toLowerCase()}`)) ||
    libIndex.get(`t:${normalizeTitle(r.title)}`)

  const activeSources = SOURCES.map((s) => s.id).filter((id) => enabled[id])

  const run = async (ids: SourceId[], q: string, f: SearchFilters, append: boolean) => {
    setState((s) => {
      const n = append ? { ...s } : {}
      for (const id of ids) n[id] = { results: append ? (s[id]?.results ?? []) : [], next: s[id]?.next, loading: true }
      return n
    })
    await Promise.all(
      ids.map(async (id) => {
        let page: SourcePage | undefined
        let error: string | undefined
        try {
          page = await searchSource(id, q, f, append ? state[id]?.next : undefined)
        } catch (e) {
          error = e instanceof Error && e.message !== 'Failed to fetch' ? e.message : "couldn't be reached"
        }
        setState((s) => ({
          ...s,
          [id]: {
            results: [...(append ? (s[id]?.results ?? []) : []), ...(page?.results ?? [])],
            next: page?.next,
            total: page?.total ?? s[id]?.total,
            loading: false,
            error,
          },
        }))
      }),
    )
  }

  const search = () => {
    const q = query.trim()
    if (!q || !activeSources.length) return
    setLastQuery(q)
    setExpanded(null)
    setRowStatus({})
    run(activeSources, q, filters, false)
  }

  const loadMore = () => {
    const ids = activeSources.filter((id) => state[id]?.next && !state[id]?.loading)
    if (ids.length) run(ids, lastQuery, filters, true)
  }

  const add = async (r: SearchResult, withPdf: boolean) => {
    const status = (msg: string) => setRowStatus((s) => ({ ...s, [r.key]: msg }))
    status(withPdf ? 'Downloading PDF…' : 'Adding…')
    const file = withPdf && r.pdfUrl ? await downloadPdf(r.pdfUrl, r.title) : null
    const id = await savePaper(
      {
        title: r.title,
        authors: r.authors,
        year: r.year,
        venue: r.venue,
        doi: r.doi,
        arxivId: r.arxivId,
        url: r.url,
        abstract: r.abstract,
        projectIds: target ? [target] : [],
      },
      file ?? undefined,
    )
    if (withPdf && !file && r.pdfUrl) {
      openExternal(r.pdfUrl)
      status(
        isDesktop
          ? "Added. This publisher blocked the download, so the PDF opened in your browser. Save it, then drag it onto the paper's details panel."
          : "Added. This publisher doesn't allow automatic downloads, so the PDF opened in a new tab. Save it, then drag it onto the paper's details panel.",
      )
    } else status(file ? 'Added with PDF.' : 'Added.')
    return id
  }

  const attach = async (paperId: string, r: SearchResult) => {
    if (!r.pdfUrl) return
    setRowStatus((s) => ({ ...s, [r.key]: 'Downloading PDF…' }))
    const file = await downloadPdf(r.pdfUrl, r.title)
    if (file) {
      await attachPdf(paperId, file)
      setRowStatus((s) => ({ ...s, [r.key]: 'PDF added to your copy.' }))
    } else {
      openExternal(r.pdfUrl)
      setRowStatus((s) => ({
        ...s,
        [r.key]: "Couldn't download automatically. The PDF opened in a new tab: save it, then drag it onto the paper.",
      }))
    }
  }

  const lists = activeSources.map((id) => state[id]?.results ?? [])
  const results = mergeResults(lists, filters)
  const loading = activeSources.some((id) => state[id]?.loading)
  const canLoadMore = activeSources.some((id) => state[id]?.next) && !loading
  const searched = Object.keys(state).length > 0

  return (
    <div className="search-view">
      <header className="toolbar">
        <h1>Find papers</h1>
        <input
          className="search"
          type="search"
          autoFocus
          placeholder="Search by topic, title, author or keywords…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <button className="primary" disabled={!query.trim() || !activeSources.length} onClick={search}>
          Search
        </button>
      </header>

      <div className="filters">
        <div className="chips">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              title={s.note}
              className={enabled[s.id] ? 'chip on' : 'chip'}
              onClick={() => setEnabled((e) => ({ ...e, [s.id]: !e[s.id] }))}
            >
              {enabled[s.id] ? '✓ ' : ''}
              {s.label}
            </button>
          ))}
        </div>
        <label className="inline">
          Years
          <input
            type="number"
            placeholder="from"
            value={filters.yearFrom ?? ''}
            onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value ? Number(e.target.value) : undefined })}
          />
          –
          <input
            type="number"
            placeholder="to"
            value={filters.yearTo ?? ''}
            onChange={(e) => setFilters({ ...filters, yearTo: e.target.value ? Number(e.target.value) : undefined })}
          />
        </label>
        <label className="inline">
          <input
            type="checkbox"
            checked={filters.openAccessOnly}
            onChange={(e) => setFilters({ ...filters, openAccessOnly: e.target.checked })}
          />
          Free PDF only
        </label>
        <select
          aria-label="Sort results"
          value={filters.sort}
          onChange={(e) => setFilters({ ...filters, sort: e.target.value as SearchFilters['sort'] })}
        >
          <option value="relevance">Best match</option>
          <option value="newest">Newest</option>
          <option value="cited">Most cited</option>
        </select>
        <label className="inline">
          Add to
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Library only</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {searched && (
        <div className="source-status">
          {activeSources.map((id) => {
            const s = state[id]
            if (!s) return null
            return (
              <span key={id} className={s.error ? 'error' : 'muted'}>
                {SOURCE_LABEL[id]}:{' '}
                {s.loading ? 'searching…' : s.error ? s.error : `${(s.total ?? s.results.length).toLocaleString()} found`}
              </span>
            )
          })}
          <span className="muted">Settings apply on your next search.</span>
        </div>
      )}

      <div className="results">
        {!searched && (
          <div className="empty">
            <h2>Search millions of papers</h2>
            <p>
              Results come from {SOURCES.map((s) => s.label).join(', ').replace(/, ([^,]*)$/, ' and $1')}, which together
              cover IEEE, ACM, Springer, Elsevier, Nature and most other journals. Papers with a free PDF are marked
              {isDesktop ? ' and download straight into your library.' : ', and arXiv PDFs download straight into your library.'}
            </p>
          </div>
        )}
        {searched && !loading && results.length === 0 && <p className="empty">No results. Try different words or fewer filters.</p>}
        <ul className="paper-list">
          {results.map((r) => {
            const libId = inLibrary(r)
            const open = expanded === r.key
            return (
              <li key={r.key} className="paper result">
                <div className="paper-main">
                  <div className="paper-title clickable" onClick={() => setExpanded(open ? null : r.key)}>
                    {r.title}
                  </div>
                  <div className="muted">
                    {r.authors.slice(0, 4).join(', ')}
                    {r.authors.length > 4 ? ' et al.' : ''}
                    {(r.venue || r.year) && r.authors.length ? ' — ' : ''}
                    {[r.venue, r.year].filter(Boolean).join(', ')}
                  </div>
                  <div className="paper-meta">
                    {r.openAccess && <span className="oa-pill">Free PDF</span>}
                    {r.citedBy ? <span className="tag-pill">Cited by {r.citedBy.toLocaleString()}</span> : null}
                    {r.sources.map((s) => (
                      <span key={s} className="tag-pill">
                        {SOURCE_LABEL[s]}
                      </span>
                    ))}
                  </div>
                  {open && (
                    <div className="abstract">
                      {r.abstract ?? <span className="muted">No abstract available.</span>}
                      <div className="row wrap">
                        {r.url && (
                          <a className="button" href={r.url} target="_blank" rel="noreferrer">
                            Publisher page
                          </a>
                        )}
                        {r.pdfUrl && (
                          <a className="button" href={r.pdfUrl} target="_blank" rel="noreferrer">
                            View PDF
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                  {rowStatus[r.key] && <p className="hint">{rowStatus[r.key]}</p>}
                </div>
                <div className="result-actions">
                  {libId ? (
                    <>
                      <button onClick={() => onOpenPaper(libId)}>✓ In library</button>
                      {r.pdfUrl && !library.find((p) => p.id === libId)?.hasPdf && (
                        <button onClick={() => attach(libId, r)}>Get PDF</button>
                      )}
                    </>
                  ) : (
                    <>
                      {r.pdfUrl && (
                        <button className="primary" onClick={() => add(r, true)}>
                          + Add with PDF
                        </button>
                      )}
                      <button className={r.pdfUrl ? '' : 'primary'} onClick={() => add(r, false)}>
                        + Add
                      </button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        {loading && <p className="empty muted">Searching…</p>}
        {canLoadMore && results.length > 0 && (
          <div className="load-more">
            <button onClick={loadMore}>Load more results</button>
          </div>
        )}
      </div>
    </div>
  )
}
