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

  it('ignores h1 and h4 headings', () => {
    expect(
      articleToc([
        { depth: 1, slug: 'title', text: 'Title' },
        { depth: 4, slug: 'aside', text: 'Aside' },
      ]),
    ).toEqual([])
  })
})
