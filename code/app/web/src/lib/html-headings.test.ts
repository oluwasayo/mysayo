import { describe, expect, it } from 'vitest'

import { mergeArticleHeadings, rawHtmlHeadings } from '@/lib/html-headings'

describe('rawHtmlHeadings', () => {
  it('reads raw h2 tags that carry an id', () => {
    expect(
      rawHtmlHeadings(`
## Built with an agent

<h2 id="a-flat-design-system" class="prose-heading-ruler">A flat <span>design system</span></h2>

## Typography and reading

<h2 id="light-dark-and-orange">Light, dark, and <span class="accent-text">orange</span></h2>
`),
    ).toEqual([
      {
        depth: 2,
        slug: 'a-flat-design-system',
        text: 'A flat design system',
      },
      {
        depth: 2,
        slug: 'light-dark-and-orange',
        text: 'Light, dark, and orange',
      },
    ])
  })
})

describe('mergeArticleHeadings', () => {
  it('inserts raw HTML headings in source order', () => {
    const markdown = `
## Built with an agent

<h2 id="a-flat-design-system">A flat design system</h2>

## Typography and reading
`
    expect(
      mergeArticleHeadings(markdown, [
        { depth: 2, slug: 'built-with-an-agent', text: 'Built with an agent' },
        {
          depth: 2,
          slug: 'typography-and-reading',
          text: 'Typography and reading',
        },
      ]),
    ).toEqual([
      { depth: 2, slug: 'built-with-an-agent', text: 'Built with an agent' },
      { depth: 2, slug: 'a-flat-design-system', text: 'A flat design system' },
      {
        depth: 2,
        slug: 'typography-and-reading',
        text: 'Typography and reading',
      },
    ])
  })
})
