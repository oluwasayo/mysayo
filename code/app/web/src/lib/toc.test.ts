import { describe, expect, it } from 'vitest'

import { articleToc, tocLinkCount } from '@/lib/toc'

describe('articleToc', () => {
  it('nests h3 headings under the preceding h2', () => {
    const items = articleToc([
      { depth: 2, slug: 'one', text: 'One' },
      { depth: 3, slug: 'one-a', text: 'One A' },
      { depth: 3, slug: 'one-b', text: 'One B' },
      { depth: 2, slug: 'two', text: 'Two' },
    ])

    expect(items).toEqual([
      {
        children: [
          { depth: 3, slug: 'one-a', text: 'One A' },
          { depth: 3, slug: 'one-b', text: 'One B' },
        ],
        depth: 2,
        slug: 'one',
        text: 'One',
      },
      { children: [], depth: 2, slug: 'two', text: 'Two' },
    ])
    expect(tocLinkCount(items)).toBe(4)
  })

  it('keeps an h3 that appears before any h2', () => {
    expect(articleToc([{ depth: 3, slug: 'solo', text: 'Solo' }])).toEqual([
      { children: [], depth: 3, slug: 'solo', text: 'Solo' },
    ])
  })

  it('keeps later h3s top-level when the post has no h2', () => {
    expect(
      articleToc([
        { depth: 3, slug: 'one', text: 'One' },
        { depth: 3, slug: 'two', text: 'Two' },
        { depth: 3, slug: 'three', text: 'Three' },
      ]),
    ).toEqual([
      { children: [], depth: 3, slug: 'one', text: 'One' },
      { children: [], depth: 3, slug: 'two', text: 'Two' },
      { children: [], depth: 3, slug: 'three', text: 'Three' },
    ])
  })

  it('keeps body h1 sections and ignores h4 headings', () => {
    expect(
      articleToc([
        { depth: 3, slug: 'five', text: 'Five' },
        { depth: 1, slug: 'caveats', text: 'Caveats' },
        { depth: 4, slug: 'aside', text: 'Aside' },
        { depth: 1, slug: 'conclusion', text: 'Conclusion' },
      ]),
    ).toEqual([
      { children: [], depth: 3, slug: 'five', text: 'Five' },
      { children: [], depth: 1, slug: 'caveats', text: 'Caveats' },
      { children: [], depth: 1, slug: 'conclusion', text: 'Conclusion' },
    ])
  })
})
