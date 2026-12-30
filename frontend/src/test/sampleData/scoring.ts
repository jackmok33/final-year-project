/** Scores the sample applicants. Real assessments are scored by the backend. */
import {
  legacySectionKeys,
  sectionKeys,
  type Outcome,
  type Rubric,
  type SectionScore,
} from '../../domain/types'

export function aggregate(
  sections: SectionScore[],
  rubric: Rubric,
  critical: boolean,
  mandatoryFailed = false,
): { overall: number | null; recommendation: Outcome; rules: string[] } {
  const keys = (rubric.weights.references ?? 0) > 0 ? sectionKeys : legacySectionKeys
  const complete = keys.every((key) => {
    const matches = sections.filter((s) => s.key === key)
    const s = matches[0]
    return (
      matches.length === 1 &&
      s?.score != null &&
      Number.isFinite(s.score) &&
      s.score >= 0 &&
      s.score <= 100
    )
  })
  const overall = complete
    ? Math.round(
        keys.reduce(
          (n, key) =>
            n + (sections.find((s) => s.key === key)!.score! * (rubric.weights[key] ?? 0)) / 100,
          0,
        ) * 100,
      ) / 100
    : null
  if (critical || !complete)
    return {
      overall,
      recommendation: 'Further review',
      rules: ['Unresolved critical or missing evidence takes precedence.'],
    }
  if (mandatoryFailed)
    return {
      overall,
      recommendation: 'Reject',
      rules: [`Verified failure: ${rubric.mandatoryRule}.`],
    }
  if (
    Math.abs(overall! - rubric.offerFrom) <= rubric.margin ||
    Math.abs(overall! - rubric.rejectBelow) <= rubric.margin
  )
    return {
      overall,
      recommendation: 'Further review',
      rules: [`Within the inclusive ±${rubric.margin}-point review margin of a threshold.`],
    }
  if (overall! >= rubric.offerFrom)
    return {
      overall,
      recommendation: 'Offer',
      rules: [`Score meets the offer threshold of ${rubric.offerFrom}.`],
    }
  if (overall! < rubric.rejectBelow)
    return {
      overall,
      recommendation: 'Reject',
      rules: [`Score is below the rejection threshold of ${rubric.rejectBelow}.`],
    }
  return {
    overall,
    recommendation: 'Further review',
    rules: ['Score lies between the offer and rejection thresholds.'],
  }
}
