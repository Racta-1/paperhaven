import { isDesktop, netFetch } from './platform'

// Search free scholarly indexes straight from the browser (no API keys).
// Checked to allow browser (CORS) requests: OpenAlex, Crossref, DataCite (arXiv), Europe PMC (PubMed).

export type SourceId = 'openalex' | 'crossref' | 'arxiv' | 'pubmed' | 's2'

const ALL_SOURCES: { id: SourceId; label: string; note: string; desktopOnly?: boolean }[] = [
  { id: 'openalex', label: 'OpenAlex', note: 'All fields, including IEEE, ACM, Springer, Elsevier, Nature' },
  { id: 'crossref', label: 'Crossref', note: 'Every journal and conference with a DOI' },
  { id: 'arxiv', label: 'arXiv', note: 'Preprints, always free PDFs' },
  { id: 'pubmed', label: 'PubMed', note: 'Medicine and life sciences (via Europe PMC)' },
  { id: 's2', label: 'Semantic Scholar', note: 'AI-curated index of 200M+ papers (desktop app only)', desktopOnly: true },
]

/** Sources available here: Semantic Scholar blocks requests from web pages, so it's desktop-only. */
export const SOURCES = ALL_SOURCES.filter((s) => isDesktop || !s.desktopOnly)

export type SortBy = 'relevance' | 'newest' | 'cited'

export interface SearchFilters {
  yearFrom?: number
  yearTo?: number
  openAccessOnly: boolean
  sort: SortBy
}

export interface SearchResult {
  key: string
  title: string
  authors: string[]
  year?: number
  venue?: string
  doi?: string
  arxivId?: string
  pmid?: string
  url?: string
  abstract?: string
  /** Direct link to a free PDF, if one is known. */
  pdfUrl?: string
  openAccess: boolean
  citedBy?: number
  sources: SourceId[]
}

export interface SourcePage {
  results: SearchResult[]
  /** Opaque cursor for the next page; undefined when there are no more. */
  next?: string
  total?: number
}

const ARXIV_DOI = /^10\.48550\/arxiv\.(.+)$/i

export function normalizeDoi(doi?: string): string | undefined {
  if (!doi) return undefined
  return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim().toLowerCase() || undefined
}

export const normalizeTitle = (t: string) =>
  t
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decodeEntities = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(1).replace(/^x/i, ''), /^#x/i.test(e) ? 16 : 10)) : (ENTITIES[e.toLowerCase()] ?? m),
  )
const stripTags = (s?: string) =>
  s ? decodeEntities(s.replace(/<[^>]+>/g, '')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || undefined : undefined

const arxivPdf = (id: string) => `https://arxiv.org/pdf/${id}`

function make(r: Omit<SearchResult, 'key'>): SearchResult {
  let doi = normalizeDoi(r.doi)
  let arxivId = r.arxivId
  const m = doi?.match(ARXIV_DOI)
  if (m) arxivId ??= m[1]
  if (arxivId) doi ??= `10.48550/arxiv.${arxivId.toLowerCase()}`
  return {
    ...r,
    title: stripTags(r.title) ?? 'Untitled',
    doi,
    arxivId,
    pdfUrl: r.pdfUrl ?? (arxivId ? arxivPdf(arxivId) : undefined),
    openAccess: r.openAccess || !!arxivId,
    key: doi ?? `t:${normalizeTitle(r.title ?? '')}`,
  }
}

async function getJson(url: string) {
  const res = await netFetch(url)
  if (!res.ok) throw new Error(res.status === 429 ? 'busy, try again in a moment' : `error ${res.status}`)
  return res.json()
}

/* ---------- OpenAlex ---------- */

function invertedToText(inv?: Record<string, number[]>): string | undefined {
  if (!inv) return undefined
  const words: string[] = []
  for (const [w, positions] of Object.entries(inv)) for (const p of positions) words[p] = w
  return words.join(' ')
}

interface OALocation {
  pdf_url?: string | null
  landing_page_url?: string | null
  is_oa?: boolean
  source?: { display_name?: string } | null
}

async function openalex(q: string, f: SearchFilters, cursor = '1'): Promise<SourcePage> {
  // Skip peer-review reports, datasets and errata, which otherwise crowd out papers.
  const filters: string[] = ['type:!peer-review|paratext|erratum|retraction|dataset']
  if (f.yearFrom || f.yearTo) filters.push(`publication_year:${f.yearFrom ?? ''}-${f.yearTo ?? ''}`)
  if (f.openAccessOnly) filters.push('is_oa:true')
  const params = new URLSearchParams({ search: q, 'per-page': '20', page: cursor })
  params.set('filter', filters.join(','))
  if (f.sort === 'newest') params.set('sort', 'publication_date:desc')
  if (f.sort === 'cited') params.set('sort', 'cited_by_count:desc')
  const data = await getJson(`https://api.openalex.org/works?${params}`)
  const results = (data.results ?? []).map(
    (w: {
      title?: string
      display_name?: string
      doi?: string
      publication_year?: number
      authorships?: { author: { display_name: string } }[]
      primary_location?: OALocation
      best_oa_location?: OALocation
      locations?: OALocation[]
      open_access?: { is_oa?: boolean }
      cited_by_count?: number
      abstract_inverted_index?: Record<string, number[]>
      ids?: { pmid?: string; arxiv?: string }
    }) => {
      const arxivUrl = w.ids?.arxiv ?? w.locations?.find((l) => l.landing_page_url?.includes('arxiv.org/abs/'))?.landing_page_url
      const arxivId = arxivUrl?.split('arxiv.org/abs/')[1]?.replace(/v\d+$/, '') || undefined
      return make({
        title: w.title ?? w.display_name ?? '',
        authors: (w.authorships ?? []).map((a) => a.author.display_name),
        year: w.publication_year,
        venue: w.primary_location?.source?.display_name ?? undefined,
        doi: w.doi,
        arxivId,
        pmid: w.ids?.pmid?.split('/').pop(),
        url: w.doi ?? w.primary_location?.landing_page_url ?? undefined,
        abstract: invertedToText(w.abstract_inverted_index),
        // Prefer arXiv's copy: it can be downloaded straight into the library.
        pdfUrl: arxivId ? arxivPdf(arxivId) : (w.best_oa_location?.pdf_url ?? undefined),
        openAccess: !!w.open_access?.is_oa,
        citedBy: w.cited_by_count,
        sources: ['openalex'],
      })
    },
  )
  const page = Number(cursor)
  return { results, total: data.meta?.count, next: page * 20 < (data.meta?.count ?? 0) ? String(page + 1) : undefined }
}

/* ---------- Crossref ---------- */

async function crossref(q: string, f: SearchFilters, cursor = '0'): Promise<SourcePage> {
  const params = new URLSearchParams({ query: q, rows: '20', offset: cursor })
  const filters: string[] = []
  if (f.yearFrom) filters.push(`from-pub-date:${f.yearFrom}`)
  if (f.yearTo) filters.push(`until-pub-date:${f.yearTo}`)
  if (filters.length) params.set('filter', filters.join(','))
  if (f.sort === 'newest') params.set('sort', 'published')
  if (f.sort === 'cited') params.set('sort', 'is-referenced-by-count')
  if (f.sort !== 'relevance') params.set('order', 'desc')
  params.set('select', 'DOI,title,author,issued,container-title,publisher,URL,abstract,is-referenced-by-count,type')
  const data = await getJson(`https://api.crossref.org/works?${params}`)
  const items = data.message?.items ?? []
  const results = items
    .filter((m: { title?: string[] }) => m.title?.[0])
    .map(
      (m: {
        DOI: string
        title: string[]
        author?: { given?: string; family?: string; name?: string }[]
        issued?: { 'date-parts'?: number[][] }
        'container-title'?: string[]
        publisher?: string
        URL?: string
        abstract?: string
        'is-referenced-by-count'?: number
      }) =>
        make({
          title: m.title[0],
          authors: (m.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(' ')),
          year: m.issued?.['date-parts']?.[0]?.[0] ?? undefined,
          venue: m['container-title']?.[0] ?? m.publisher,
          doi: m.DOI,
          url: m.URL,
          abstract: stripTags(m.abstract)?.replace(/^abstract\s*/i, ''),
          openAccess: false,
          citedBy: m['is-referenced-by-count'],
          sources: ['crossref'],
        }),
    )
  const offset = Number(cursor) + 20
  const total = data.message?.['total-results'] ?? 0
  // Crossref doesn't know about free PDFs, so skip it when only open access is wanted.
  return { results, total, next: offset < Math.min(total, 1000) ? String(offset) : undefined }
}

/* ---------- arXiv (through DataCite, which registers every arXiv DOI) ---------- */

async function arxiv(q: string, f: SearchFilters, cursor = '1'): Promise<SourcePage> {
  let query = q
  if (f.yearFrom || f.yearTo) query += ` AND publicationYear:[${f.yearFrom ?? '*'} TO ${f.yearTo ?? '*'}]`
  const params = new URLSearchParams({ query, 'client-id': 'arxiv.content', 'page[size]': '20', 'page[number]': cursor })
  if (f.sort === 'newest') params.set('sort', '-published')
  const data = await getJson(`https://api.datacite.org/dois?${params}`)
  const results = (data.data ?? []).map(
    (d: {
      id: string
      attributes: {
        titles?: { title: string }[]
        creators?: { name: string; givenName?: string; familyName?: string }[]
        publicationYear?: number
        descriptions?: { description: string; descriptionType: string }[]
        citationCount?: number
      }
    }) => {
      const a = d.attributes
      const id = d.id.replace(ARXIV_DOI, '$1')
      return make({
        title: a.titles?.[0]?.title ?? `arXiv:${id}`,
        authors: (a.creators ?? []).map((c) => (c.givenName && c.familyName ? `${c.givenName} ${c.familyName}` : c.name)),
        year: a.publicationYear ? Number(a.publicationYear) : undefined,
        venue: 'arXiv',
        doi: d.id,
        arxivId: id,
        url: `https://arxiv.org/abs/${id}`,
        abstract: a.descriptions?.find((x) => x.descriptionType === 'Abstract')?.description,
        openAccess: true,
        sources: ['arxiv'],
      })
    },
  )
  const page = Number(cursor)
  return { results, total: data.meta?.total, next: page < (data.meta?.totalPages ?? 0) ? String(page + 1) : undefined }
}

/* ---------- PubMed (through Europe PMC, which mirrors all of PubMed) ---------- */

async function pubmed(q: string, f: SearchFilters, cursor = '*'): Promise<SourcePage> {
  let query = `(${q}) AND SRC:MED`
  if (f.yearFrom || f.yearTo) query += ` AND PUB_YEAR:[${f.yearFrom ?? 1800} TO ${f.yearTo ?? 3000}]`
  if (f.openAccessOnly) query += ' AND OPEN_ACCESS:y'
  if (f.sort === 'newest') query += ' sort_date:y'
  const params = new URLSearchParams({ query, format: 'json', pageSize: '20', resultType: 'core', cursorMark: cursor })
  if (f.sort === 'cited') params.set('sort', 'CITED desc')
  const data = await getJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params}`)
  const results = (data.resultList?.result ?? []).map(
    (r: {
      title: string
      authorString?: string
      authorList?: { author?: { fullName?: string; firstName?: string; lastName?: string }[] }
      pubYear?: string
      journalInfo?: { journal?: { title?: string } }
      doi?: string
      pmid?: string
      pmcid?: string
      abstractText?: string
      isOpenAccess?: string
      citedByCount?: number
    }) =>
      make({
        title: r.title?.replace(/\.$/, ''),
        authors:
          r.authorList?.author?.map((a) => (a.firstName && a.lastName ? `${a.firstName} ${a.lastName}` : (a.fullName ?? ''))) ??
          r.authorString?.split(', ') ??
          [],
        year: r.pubYear ? Number(r.pubYear) : undefined,
        venue: r.journalInfo?.journal?.title,
        doi: r.doi,
        pmid: r.pmid,
        url: r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : undefined,
        abstract: stripTags(r.abstractText),
        pdfUrl: r.pmcid && r.isOpenAccess === 'Y' ? `https://europepmc.org/articles/${r.pmcid}?pdf=render` : undefined,
        openAccess: r.isOpenAccess === 'Y',
        citedBy: r.citedByCount,
        sources: ['pubmed'],
      }),
  )
  const next = data.nextCursorMark && data.nextCursorMark !== cursor && results.length ? data.nextCursorMark : undefined
  return { results, total: data.hitCount, next }
}

/* ---------- Semantic Scholar (desktop app only) ---------- */

async function semanticScholar(q: string, f: SearchFilters, cursor = '0'): Promise<SourcePage> {
  const params = new URLSearchParams({
    query: q,
    limit: '20',
    offset: cursor,
    fields: 'title,authors,year,venue,externalIds,openAccessPdf,isOpenAccess,citationCount,abstract,url',
  })
  if (f.yearFrom || f.yearTo) params.set('year', `${f.yearFrom ?? ''}-${f.yearTo ?? ''}`)
  if (f.openAccessOnly) params.set('openAccessPdf', '')
  const data = await getJson(`https://api.semanticscholar.org/graph/v1/paper/search?${params}`)
  const results = (data.data ?? []).map(
    (p: {
      title: string
      authors?: { name: string }[]
      year?: number
      venue?: string
      externalIds?: { DOI?: string; ArXiv?: string; PubMed?: string }
      openAccessPdf?: { url?: string } | null
      isOpenAccess?: boolean
      citationCount?: number
      abstract?: string
      url?: string
    }) =>
      make({
        title: p.title,
        authors: (p.authors ?? []).map((a) => a.name),
        year: p.year,
        venue: p.venue || undefined,
        doi: p.externalIds?.DOI,
        arxivId: p.externalIds?.ArXiv,
        pmid: p.externalIds?.PubMed,
        url: p.externalIds?.DOI ? `https://doi.org/${p.externalIds.DOI}` : p.url,
        abstract: p.abstract ?? undefined,
        pdfUrl: p.openAccessPdf?.url || undefined,
        openAccess: !!p.isOpenAccess || !!p.openAccessPdf?.url,
        citedBy: p.citationCount,
        sources: ['s2'],
      }),
  )
  const offset = Number(cursor) + 20
  return { results, total: data.total, next: data.next !== undefined && offset < Math.min(data.total ?? 0, 1000) ? String(offset) : undefined }
}

const FETCHERS: Record<SourceId, (q: string, f: SearchFilters, cursor?: string) => Promise<SourcePage>> = {
  openalex,
  crossref,
  arxiv,
  pubmed,
  s2: semanticScholar,
}

export const searchSource = (id: SourceId, q: string, f: SearchFilters, cursor?: string) => FETCHERS[id](q, f, cursor)

/* ---------- Merging ---------- */

function combine(a: SearchResult, b: SearchResult): SearchResult {
  return {
    ...a,
    authors: a.authors.length ? a.authors : b.authors,
    year: a.year ?? b.year,
    venue: a.venue && a.venue !== 'arXiv' ? a.venue : (b.venue ?? a.venue),
    doi: a.doi?.match(ARXIV_DOI) && b.doi && !b.doi.match(ARXIV_DOI) ? b.doi : (a.doi ?? b.doi),
    arxivId: a.arxivId ?? b.arxivId,
    pmid: a.pmid ?? b.pmid,
    url: a.url ?? b.url,
    abstract: a.abstract ?? b.abstract,
    pdfUrl: a.arxivId || b.arxivId ? arxivPdf((a.arxivId ?? b.arxivId)!) : (a.pdfUrl ?? b.pdfUrl),
    openAccess: a.openAccess || b.openAccess,
    citedBy: Math.max(a.citedBy ?? 0, b.citedBy ?? 0) || undefined,
    sources: [...new Set([...a.sources, ...b.sources])],
  }
}

/**
 * Merge per-source result lists, removing duplicates (same DOI, arXiv id or title).
 * For relevance, sources are interleaved so each one's best matches come first.
 */
export function mergeResults(lists: SearchResult[][], f: Pick<SearchFilters, 'sort' | 'openAccessOnly'>): SearchResult[] {
  const ordered: SearchResult[] = []
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest; i++) for (const l of lists) if (l[i]) ordered.push(l[i])

  const merged: SearchResult[] = []
  const index = new Map<string, number>()
  for (const r of ordered) {
    const keys = [r.doi, r.arxivId && `arxiv:${r.arxivId.toLowerCase()}`, `t:${normalizeTitle(r.title)}`].filter(
      (k): k is string => !!k && k !== 't:',
    )
    const hit = keys.map((k) => index.get(k)).find((x) => x !== undefined)
    if (hit !== undefined) merged[hit] = combine(merged[hit], r)
    else merged.push(r)
    const at = hit ?? merged.length - 1
    const m = merged[at]
    for (const k of [...keys, m.doi, m.arxivId && `arxiv:${m.arxivId.toLowerCase()}`]) if (k) index.set(k, at)
  }

  let out = f.openAccessOnly ? merged.filter((r) => r.openAccess) : merged
  if (f.sort === 'newest') out = [...out].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
  if (f.sort === 'cited') out = [...out].sort((a, b) => (b.citedBy ?? 0) - (a.citedBy ?? 0))
  return out
}

/* ---------- PDF download ---------- */

/**
 * Try to download a PDF. In the web app this works for arXiv, since most publishers block
 * downloads from web pages; the desktop app can download from most sites. Returns null when
 * it can't, and the caller should open the link instead.
 */
export async function downloadPdf(url: string, name: string): Promise<File | null> {
  try {
    const res = await netFetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer())
    const isPdf = String.fromCharCode(...head) === '%PDF-'
    if (!isPdf) return null
    const safe = name.replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'paper'
    return new File([blob], `${safe}.pdf`, { type: 'application/pdf' })
  } catch {
    return null
  }
}
