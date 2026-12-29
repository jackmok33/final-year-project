/** Tests for rules.ts. */
import { describe, expect, it } from 'vitest'
import { rubric as baseRubric } from '../test/fixtures'
import { csvCell, validateRubric } from './rules'
describe('criteria and CSV rules', () => {
  const fourCriteria = {
    ...baseRubric,
    weights: { academic: 40, cv: 25, statement: 25, references: 10 },
  }
  it('accepts a fourth section and refuses a weight that is not a number', () => {
    expect(validateRubric(fourCriteria)).toBeNull()
    expect(
      validateRubric({ ...fourCriteria, weights: { ...fourCriteria.weights, references: NaN } }),
    ).toContain('100%')
  })
  it('rejects invalid weights, non-finite values, thresholds and empty rules', () => {
    expect(
      validateRubric({ ...baseRubric, weights: { academic: 40, cv: 25, statement: 25 } }),
    ).toContain('100%')
    expect(validateRubric({ ...baseRubric, offerFrom: 50 })).toContain('thresholds')
    expect(validateRubric({ ...baseRubric, margin: NaN })).toContain('thresholds')
    expect(validateRubric({ ...baseRubric, mandatoryRule: '' })).toContain('required')
  })
  it('escapes CSV quoting and neutralises spreadsheet formula prefixes', () => {
    expect(csvCell('=1+2')).toBe('"\'=1+2"')
    expect(csvCell('  @SUM(A1)')).toBe('"\'  @SUM(A1)"')
    expect(csvCell('"hello"')).toBe('"""hello"""')
  })
})
