import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadPdf, mergeResults, searchSource, type SearchFilters, type SearchResult } from './search'

// Trimmed copies of real responses captured from each API.
const FIXTURES: Record<string, unknown> = {
  'api.openalex.org': {
    meta: { count: 4193893 },
    results: [
      {
        doi: 'https://doi.org/10.48550/arxiv.1706.03762',
        title: 'Attention Is All You Need',
        publication_year: 2017,
        ids: { arxiv: 'https://arxiv.org/abs/1706.03762' },
        primary_location: { source: { display_name: 'neural information processing systems' } },
        open_access: { is_oa: true },
        authorships: [{ author: { display_name: 'Ashish Vaswani' } }, { author: { display_name: 'Noam Shazeer' } }],
        cited_by_count: 130733,
        abstract_inverted_index: { The: [0], dominant: [1], sequence: [2], models: [3] },
      },
      {
        doi: 'https://doi.org/10.1609/aaai.v34i07.6693',
        title: 'Channel Attention Is All You Need for Video Frame Interpolation',
        publication_year: 2020,
        primary_location: { source: { display_name: 'Proceedings of the AAAI Conference on Artificial Intelligence' } },
        best_oa_location: { pdf_url: null },
        locations: [{ landing_page_url: 'https://doi.org/10.1609/aaai.v34i07.6693', pdf_url: null }],
        open_access: { is_oa: true },
        authorships: [{ author: { display_name: 'Myungsub Choi' } }],
        cited_by_count: 426,
      },
    ],
  },
  'api.crossref.org': {
    message: {
      'total-results': 1413707,
      items: [
        {
          DOI: '10.2139/ssrn.4993784',
          title: ['Attention Is All You Need: An Analysis Of The Valuation Of Artificial Intelligence Tokens'],
          author: [{ given: 'Mfon', family: 'Akpan' }],
          issued: { 'date-parts': [[2024]] },
          publisher: 'Elsevier BV',
          abstract: '<jats:p>This study discusses the parameters</jats:p>',
          'is-referenced-by-count': 0,
          URL: 'https://doi.org/10.2139/ssrn.4993784',
        },
        {
          DOI: '10.48550/arXiv.1706.03762',
          title: ['Attention Is All You Need'],
          author: [{ given: 'Ashish', family: 'Vaswani' }],
          issued: { 'date-parts': [[2017]] },
          publisher: 'arXiv',
        },
      ],
    },
  },
  'api.datacite.org': {
    meta: { total: 81, totalPages: 27, page: 1 },
    data: [
      {
        id: '10.48550/arxiv.2503.05840',
        attributes: {
          titles: [{ title: 'Slim attention: K-cache is all you need for MHA' }],
          creators: [{ name: 'Graef, Nils', givenName: 'Nils', familyName: 'Graef' }],
          publicationYear: 2025,
          descriptions: [
            { descriptionType: 'Abstract', description: 'Slim attention shrinks the context memory.' },
            { descriptionType: 'Other', description: '18 pages' },
          ],
        },
      },
    ],
  },
  'www.ebi.ac.uk': {
    hitCount: 164245,
    nextCursorMark: 'AoIIQDz5Zyg1NzA3MDgwNg==',
    resultList: {
      result: [
        {
          pmid: '43135323',
          pmcid: 'PMC13830811',
          doi: '10.34133/bmef.0348',
          title: 'An Integrated Microfluidic CRISPR-Cas12a Platform for Detection of &lt;i&gt;Mycoplasma pneumoniae&lt;/i&gt;.',
          authorString: 'He C, Luo H',
          journalInfo: { journal: { title: 'BME frontiers' } },
          pubYear: '2026',
          abstractText: '<b>Objective:</b> The aim of this study',
          isOpenAccess: 'Y',
          citedByCount: 3,
        },
      ],
    },
  },
}

const calls: string[] = []
function mockFetch() {
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    const host = new URL(url).host
    return new Response(JSON.stringify(FIXTURES[host]), { status: 200 })
  })
}
afterEach(() => {
  vi.unstubAllGlobals()
  calls.length = 0
})

const f: SearchFilters = { openAccessOnly: false, sort: 'relevance' }

describe('sources', () => {
  it('reads OpenAlex, preferring the arXiv PDF', async () => {
    mockFetch()
    const page = await searchSource('openalex', 'attention', { ...f, yearFrom: 2015, openAccessOnly: true })
    expect(new URL(calls[0]).searchParams.get('filter')).toBe('type:!peer-review|paratext|erratum|retraction|dataset,publication_year:2015-,is_oa:true')
    const [a, b] = page.results
    expect(a).toMatchObject({
      title: 'Attention Is All You Need',
      arxivId: '1706.03762',
      doi: '10.48550/arxiv.1706.03762',
      pdfUrl: 'https://arxiv.org/pdf/1706.03762',
      abstract: 'The dominant sequence models',
      citedBy: 130733,
    })
    expect(b.pdfUrl).toBeUndefined()
    expect(b.openAccess).toBe(true)
    expect(page.next).toBe('2')
  })

  it('reads Crossref and cleans abstracts', async () => {
    mockFetch()
    const page = await searchSource('crossref', 'attention', f)
    expect(page.results[0]).toMatchObject({ authors: ['Mfon Akpan'], year: 2024, abstract: 'This study discusses the parameters' })
    expect(page.results[1].arxivId).toBe('1706.03762')
    expect(page.next).toBe('20')
  })

  it('reads arXiv through DataCite', async () => {
    mockFetch()
    const page = await searchSource('arxiv', 'attention', f)
    expect(page.results[0]).toMatchObject({
      arxivId: '2503.05840',
      authors: ['Nils Graef'],
      abstract: 'Slim attention shrinks the context memory.',
      pdfUrl: 'https://arxiv.org/pdf/2503.05840',
      openAccess: true,
    })
    expect(page.next).toBe('2')
  })

  it('reads PubMed through Europe PMC', async () => {
    mockFetch()
    const page = await searchSource('pubmed', 'crispr', { ...f, yearFrom: 2020, yearTo: 2024 })
    expect(new URL(calls[0]).searchParams.get('query')).toContain('PUB_YEAR:[2020 TO 2024]')
    expect(page.results[0]).toMatchObject({
      title: 'An Integrated Microfluidic CRISPR-Cas12a Platform for Detection of Mycoplasma pneumoniae',
      abstract: 'Objective: The aim of this study',
      pdfUrl: 'https://europepmc.org/articles/PMC13830811?pdf=render',
      url: 'https://pubmed.ncbi.nlm.nih.gov/43135323/',
    })
    expect(page.next).toBe('AoIIQDz5Zyg1NzA3MDgwNg==')
  })
})

describe('mergeResults', () => {
  it('merges the same paper from different sources', async () => {
    mockFetch()
    const oa = (await searchSource('openalex', 'x', f)).results
    const cr = (await searchSource('crossref', 'x', f)).results
    const merged = mergeResults([oa, cr], f)
    const attention = merged.filter((r) => r.title === 'Attention Is All You Need')
    expect(attention).toHaveLength(1)
    expect(attention[0].sources).toEqual(['openalex', 'crossref'])
    expect(merged).toHaveLength(3)
  })

  it('merges by title when DOIs differ or are missing', () => {
    const r = (o: Partial<SearchResult>): SearchResult => ({
      key: o.title ?? '',
      title: 'T',
      authors: [],
      openAccess: false,
      sources: ['crossref'],
      ...o,
    })
    const merged = mergeResults(
      [[r({ title: 'Deep Learning', doi: '10.1/a' })], [r({ title: 'Deep  learning.', sources: ['pubmed'], openAccess: true })]],
      { sort: 'relevance', openAccessOnly: true },
    )
    expect(merged).toHaveLength(1)
    expect(merged[0].openAccess).toBe(true)
    expect(merged[0].doi).toBe('10.1/a')
  })

  it('sorts by citations', () => {
    const r = (title: string, citedBy: number): SearchResult => ({ key: title, title, authors: [], openAccess: false, citedBy, sources: ['openalex'] })
    const merged = mergeResults([[r('a', 1), r('b', 9), r('c', 5)]], { sort: 'cited', openAccessOnly: false })
    expect(merged.map((x) => x.title)).toEqual(['b', 'c', 'a'])
  })
})

describe('downloadPdf', () => {
  it('returns a File for real PDFs and null otherwise', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('good') ? new Response('%PDF-1.7 data') : new Response('<html>login</html>'),
    )
    const ok = await downloadPdf('https://x/good', 'My: Paper?')
    expect(ok?.name).toBe('My Paper.pdf')
    expect(await downloadPdf('https://x/bad', 'p')).toBeNull()
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await downloadPdf('https://x/good', 'p')).toBeNull()
  })
})

describe('Semantic Scholar', () => {
  it('reads search results', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      return new Response(
        JSON.stringify({
          total: 120,
          offset: 0,
          next: 20,
          data: [
            {
              title: 'Semantic Entropy Probes',
              authors: [{ name: 'Jannik Kossen' }],
              year: 2024,
              venue: 'arXiv.org',
              externalIds: { ArXiv: '2406.15927', DOI: '10.48550/arXiv.2406.15927' },
              openAccessPdf: { url: 'https://arxiv.org/pdf/2406.15927' },
              isOpenAccess: true,
              citationCount: 392,
              abstract: 'Cheap hallucination detection.',
            },
          ],
        }),
      )
    })
    const page = await searchSource('s2', 'semantic entropy', { ...f, yearFrom: 2023, openAccessOnly: true })
    const params = new URL(calls[0]).searchParams
    expect(params.get('year')).toBe('2023-')
    expect(params.has('openAccessPdf')).toBe(true)
    expect(page.results[0]).toMatchObject({ arxivId: '2406.15927', citedBy: 392, pdfUrl: 'https://arxiv.org/pdf/2406.15927', sources: ['s2'] })
    expect(page.next).toBe('20')
  })
})
