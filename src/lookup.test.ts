import { describe, expect, it } from 'vitest'
import { extractIdentifiers, parseIdentifier } from './lookup'

describe('parseIdentifier', () => {
  it.each([
    ['10.1109/CVPR.2016.90', { kind: 'doi', value: '10.1109/CVPR.2016.90' }],
    ['https://doi.org/10.1038/nature14539', { kind: 'doi', value: '10.1038/nature14539' }],
    ['https://ieeexplore.ieee.org/document/x?doi=10.1109/5.771073.', { kind: 'doi', value: '10.1109/5.771073' }],
    ['https://link.springer.com/article/10.1007/s11263-015-0816-y', { kind: 'doi', value: '10.1007/s11263-015-0816-y' }],
    ['https://arxiv.org/abs/1706.03762v7', { kind: 'arxiv', value: '1706.03762' }],
    ['https://arxiv.org/pdf/2301.00001', { kind: 'arxiv', value: '2301.00001' }],
    ['arXiv:2106.09685', { kind: 'arxiv', value: '2106.09685' }],
    ['1706.03762', { kind: 'arxiv', value: '1706.03762' }],
    ['https://doi.org/10.48550/arXiv.1706.03762', { kind: 'arxiv', value: '1706.03762' }],
  ])('%s', (input, expected) => expect(parseIdentifier(input)).toEqual(expected))

  it('rejects text with no identifier', () => {
    expect(parseIdentifier('attention is all you need')).toBeNull()
  })
})

describe('extractIdentifiers', () => {
  it('finds several ids separated by commas, spaces, semicolons and new lines', () => {
    const text = `10.1109/CVPR.2016.90, https://arxiv.org/abs/1706.03762;arXiv:2106.09685
      https://doi.org/10.1038/nature14539   not-an-id, 10.1109/CVPR.2016.90`
    expect(extractIdentifiers(text)).toEqual([
      { kind: 'doi', value: '10.1109/CVPR.2016.90' },
      { kind: 'arxiv', value: '1706.03762' },
      { kind: 'arxiv', value: '2106.09685' },
      { kind: 'doi', value: '10.1038/nature14539' },
    ])
  })

  it('reads Markdown links from a reading list', () => {
    const md = `| Paper A | KDD 2025 | 279 | [arXiv 2503.15850](https://arxiv.org/abs/2503.15850) |
| Paper B | JAMIA 2024 | 197 | [doi 10.1093/jamia/ocae254](https://doi.org/10.1093/jamia/ocae254) *(publisher only)* |`
    expect(extractIdentifiers(md)).toEqual([
      { kind: 'arxiv', value: '2503.15850' },
      { kind: 'doi', value: '10.1093/jamia/ocae254' },
    ])
  })
})
