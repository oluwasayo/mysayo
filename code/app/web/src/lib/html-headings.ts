import type { ArticleHeading } from '@/lib/toc'

const rawHtmlHeading = /^<h([23])\b([^>]*)>([\s\S]*)<\/h\1>\s*$/i

const headingId = (attrs: string) => attrs.match(/\sid=(["'])(.*?)\1/i)?.[2]

const headingText = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const rawHtmlHeadings = (markdown: string) => {
  const headings: ArticleHeading[] = []
  let inFence = false

  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }

    const match = rawHtmlHeading.exec(line.trim())
    if (!match) {
      continue
    }

    const id = headingId(match[2] ?? '')
    const text = headingText(match[3] ?? '')
    if (!id || !text) {
      continue
    }

    headings.push({
      depth: Number(match[1]),
      slug: id,
      text,
    })
  }

  return headings
}

export const mergeArticleHeadings = (
  markdown: string,
  markdownHeadings: ArticleHeading[],
) => {
  const htmlHeadings = rawHtmlHeadings(markdown)
  if (htmlHeadings.length === 0) {
    return markdownHeadings
  }

  const tocMarkdownHeadings = markdownHeadings.filter(
    heading =>
      heading.depth === 1 || heading.depth === 2 || heading.depth === 3,
  )
  const merged: ArticleHeading[] = []
  let markdownIndex = 0
  let htmlIndex = 0
  let inFence = false

  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }

    if (/^#{1,3}\s+/.test(line)) {
      const heading = tocMarkdownHeadings[markdownIndex]
      markdownIndex += 1
      if (heading) {
        merged.push(heading)
      }
      continue
    }

    if (rawHtmlHeading.test(line.trim())) {
      const heading = htmlHeadings[htmlIndex]
      htmlIndex += 1
      if (heading) {
        merged.push(heading)
      }
    }
  }

  if (
    markdownIndex !== tocMarkdownHeadings.length ||
    htmlIndex !== htmlHeadings.length
  ) {
    return [...tocMarkdownHeadings, ...htmlHeadings]
  }

  return merged
}
