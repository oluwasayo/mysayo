export type ArticleHeading = {
  depth: number
  slug: string
  text: string
}

export type TocItem = ArticleHeading & {
  children: ArticleHeading[]
}

export const articleToc = (headings: ArticleHeading[]) => {
  const items: TocItem[] = []

  for (const heading of headings) {
    if (heading.depth === 1 || heading.depth === 2) {
      items.push({ ...heading, children: [] })
      continue
    }

    if (heading.depth !== 3) {
      continue
    }

    const parent = items.at(-1)
    if (parent?.depth === 2) {
      parent.children.push(heading)
      continue
    }

    items.push({ ...heading, children: [] })
  }

  return items
}

export const tocLinkCount = (items: TocItem[]) =>
  items.reduce((count, item) => count + 1 + item.children.length, 0)
