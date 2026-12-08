import { netFetch } from './platform'

// Look up paper details from free, open APIs (no keys needed).
// Crossref covers DOIs from IEEE, Elsevier, Springer, Nature, ACM and most journals.
// DataCite covers arXiv DOIs (10.48550/arXiv.*).

export interface PaperMeta {
  title: string
  authors: string[]
  year?: number
  venue?: string
  doi?: string
  arxivId?: string
  url?: string
  abstract?: string
}

export type ParsedId = { kind: 'doi'; value: string } | { kind: 'arxiv'; value: string }

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>]+)/i
const ARXIV_RE = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:\s*)?(\d{4}\.\d{4,5})(?:v\d+)?/i

/** Pull a DOI or arXiv id out of a pasted DOI, URL or id. */
export function parseIdentifier(input: string): ParsedId | null {
  const text = decodeURIComponent(input.trim())
  const arxivDoi = text.match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i)
  if (arxivDoi) return { kind: 'arxiv', value: arxivDoi[1] }
  const doi = text.match(DOI_RE)
  if (doi) return { kind: 'doi', value: doi[1].replace(/[.,;)\]]+$/, '').replace(/\.pdf$/i, '') }
  const arxiv = text.match(ARXIV_RE)
  if (arxiv && (/arxiv/i.test(text) || /^\d{4}\.\d{4,5}(v\d+)?$/.test(text))) return { kind: 'arxiv', value: arxiv[1] }
  return null
}

const stripTags = (s?: string) => s?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || undefined

async function crossref(doi: string): Promise<PaperMeta> {
  const res = await netFetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`)
  if (!res.ok) throw new Error(res.status === 404 ? 'No paper found for that DOI.' : `Lookup failed (${res.status}).`)
  const m = (await res.json()).message
  const date = m.issued?.['date-parts']?.[0]?.[0] ?? m.published?.['date-parts']?.[0]?.[0]
  return {
    title: stripTags(m.title?.[0]) ?? doi,
    authors: (m.author ?? []).map((a: { given?: string; family?: string; name?: string }) =>
      a.name ?? [a.given, a.family].filter(Boolean).join(' '),
    ),
    year: date ? Number(date) : undefined,
    venue: m['container-title']?.[0] ?? m.publisher,
    doi: m.DOI ?? doi,
    url: m.URL ?? `https://doi.org/${doi}`,
    abstract: stripTags(m.abstract),
  }
}

async function arxiv(id: string): Promise<PaperMeta> {
  const res = await netFetch(`https://api.datacite.org/dois/10.48550/arxiv.${id}`)
  if (!res.ok) throw new Error(res.status === 404 ? 'No arXiv paper found with that id.' : `Lookup failed (${res.status}).`)
  const a = (await res.json()).data.attributes
  return {
    title: a.titles?.[0]?.title ?? `arXiv:${id}`,
    authors: (a.creators ?? []).map((c: { name: string; givenName?: string; familyName?: string }) =>
      c.givenName && c.familyName ? `${c.givenName} ${c.familyName}` : c.name,
    ),
    year: a.publicationYear ? Number(a.publicationYear) : undefined,
    venue: 'arXiv',
    doi: `10.48550/arXiv.${id}`,
    arxivId: id,
    url: `https://arxiv.org/abs/${id}`,
    abstract: a.descriptions?.find((d: { descriptionType: string }) => d.descriptionType === 'Abstract')?.description,
  }
}

/**
 * Find every DOI and arXiv id in pasted text: one per line, separated by commas,
 * semicolons or spaces, or inside Markdown links. Duplicates are removed.
 */
export function extractIdentifiers(text: string): ParsedId[] {
  const seen = new Set<string>()
  const out: ParsedId[] = []
  for (const token of text.replace(/\]\(/g, ' ').split(/[\s,;]+/)) {
    if (!token) continue
    const id = parseIdentifier(token.replace(/^[[(<"']+/, ''))
    if (!id) continue
    const key = `${id.kind}:${id.value.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(id)
  }
  return out
}

export const lookupId = (id: ParsedId): Promise<PaperMeta> => (id.kind === 'doi' ? crossref(id.value) : arxiv(id.value))

export async function lookupPaper(input: string): Promise<PaperMeta> {
  const id = parseIdentifier(input)
  if (!id) throw new Error("That doesn't look like a DOI or arXiv link.")
  return lookupId(id)
}

/** Open-access PDF link for an arXiv paper. */
export const arxivPdfUrl = (id: string) => `https://arxiv.org/pdf/${id}`
