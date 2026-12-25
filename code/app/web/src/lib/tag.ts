import {
  enumValuesToRecord,
  enumValueToSlug,
  enumValueToText,
} from '@shared/lib/enum'

export const Tag = {
  Agile: 'AGILE',
  Architecture: 'ARCHITECTURE',
  Astro: 'ASTRO',
  Backend: 'BACKEND',
  Cloudflare: 'CLOUDFLARE',
  CodeReview: 'CODE_REVIEW',
  Compilers: 'COMPILERS',
  Cursor: 'CURSOR',
  CycleTime: 'CYCLE_TIME',
  Design: 'DESIGN',
  DistributedSystems: 'DISTRIBUTED_SYSTEMS',
  Efficiency: 'EFFICIENCY',
  EngineeringEffectiveness: 'ENGINEERING_EFFECTIVENESS',
  Frontend: 'FRONTEND',
  InformationTheory: 'INFORMATION_THEORY',
  Lambda: 'LAMBDA',
  LargeLanguageModels: 'LARGE_LANGUAGE_MODELS',
  Postgres: 'POSTGRES',
  PullRequest: 'PULL_REQUEST',
  S3: 'S3',
  SoftwareEngineering: 'SOFTWARE_ENGINEERING',
  SQS: 'SQS',
  Substack: 'SUBSTACK',
  Terraform: 'TERRAFORM',
  Testing: 'TESTING',
  Throughput: 'THROUGHPUT',
  VibeCoding: 'VIBE_CODING',
} as const

export type Tag = (typeof Tag)[keyof typeof Tag]

export const tagValues = Object.values(Tag) as [Tag, ...Tag[]]

/** Acronym tags where the generic Title Case derivation is wrong. */
const tagLabelOverrides: Partial<Record<Tag, string>> = {
  [Tag.SQS]: 'SQS',
}

export const tagLabels = {
  ...enumValuesToRecord(tagValues, enumValueToText),
  ...tagLabelOverrides,
}

/** URL slug per tag — for future /writing/tags/{slug} archive pages. */
export const tagSlugs = enumValuesToRecord(tagValues, enumValueToSlug)

export const getTagLabel = (tag: Tag) => tagLabels[tag]

/** Substack publication tag slug → site Tag value. */
export const substackTagSlugToTag: Record<string, Tag> = {
  agile: Tag.Agile,
  'code-review': Tag.CodeReview,
  compilers: Tag.Compilers,
  'cycle-time': Tag.CycleTime,
  efficiency: Tag.Efficiency,
  'engineering-effectiveness': Tag.EngineeringEffectiveness,
  'information-theory': Tag.InformationTheory,
  'large-language-models': Tag.LargeLanguageModels,
  'pull-request': Tag.PullRequest,
  'software-engineering': Tag.SoftwareEngineering,
  testing: Tag.Testing,
  throughput: Tag.Throughput,
  'vibe-coding': Tag.VibeCoding,
}
