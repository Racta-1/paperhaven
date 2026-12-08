import { describe, expect, it } from 'vitest'
import { parseIdentifier } from './lookup'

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
