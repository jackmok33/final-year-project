/** Groups overall assessment scores into fixed bands for the analytics chart. */
export interface ScoreBand {
  from: number
  to: number
  count: number
}

/** Below 40, then ten-point bands to 100. Applicants without a score are left out. */
export function scoreDistribution(scores: readonly (number | null)[]): ScoreBand[] {
  const starts = [0, 40, 50, 60, 70, 80, 90]
  return starts.map((from, index) => {
    const next = starts[index + 1]
    return {
      from,
      to: next ?? 100,
      count: scores.filter(
        (score) => score !== null && score >= from && (next === undefined || score < next),
      ).length,
    }
  })
}
