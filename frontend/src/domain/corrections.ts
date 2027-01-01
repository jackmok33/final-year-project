/** Rules for correcting a fact that the AI read: what can be replaced and what still applies. */
import type { AssessmentRun, Citation, Correction, DocumentType, SectionKey } from './types'

/** Matches the longest quote the AI can record. */
export const MAX_FACT_LENGTH = 160

/** The document each section is read from first, used when a missing fact is added. */
export const sectionDocumentTypes: Record<SectionKey, DocumentType> = {
  academic: 'transcript',
  cv: 'cv',
  statement: 'statement',
  references: 'reference',
}

/** Corrections that have not been replaced by a later correction of the same fact. */
export function currentCorrections(corrections: Correction[]): Correction[] {
  return corrections.filter(
    (item, index) =>
      !corrections
        .slice(index + 1)
        .some(
          (later) =>
            later.section === item.section &&
            (later.original === item.value || later.value === item.value),
        ),
  )
}

/** Every distinct fact a tutor can correct in one section, with where it was read. */
export function correctableFacts(
  run: AssessmentRun,
  corrections: Correction[],
  section: SectionKey,
): Citation[] {
  const facts = [
    ...(run.sections.find((item) => item.key === section)?.citations ?? []),
    ...currentCorrections(corrections)
      .filter((item) => item.section === section)
      .map((item) => item.citation),
  ]
  return [...new Map(facts.map((fact) => [fact.claim, fact])).values()]
}

/** The section a review flag is about, when a corrected fact could resolve it. */
export function flagSection(code: string): SectionKey | undefined {
  if (code === 'GRADE_MISMATCH' || code === 'ACADEMIC_REQUIREMENT') return 'academic'
  const match =
    /^(ACADEMIC|CV|STATEMENT|REFERENCES)_(NEEDS_REVIEW|PAGES_UNREAD|GRADE_UNCONFIRMED)$/.exec(code)
  return match ? (match[1].toLowerCase() as SectionKey) : undefined
}
