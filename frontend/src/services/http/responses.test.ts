/** Tests for responses.ts. */
import { describe, expect, it } from 'vitest'
import { correction, documents, run } from '../../test/fixtures'
import { applicationResponse } from '../../test/responseFixtures'
import { responses } from './responses'

type Detail = ReturnType<typeof applicationResponse>
const accepts = (value: unknown) => responses.application.safeParse(value).success

describe('application response', () => {
  it('keeps the saved history, and treats null as a missing value', () => {
    const value = applicationResponse()
    Object.assign(value.application.runs[0], { parentRunId: null, error: null })
    value.application.corrections.push(correction)
    const result = responses.application.parse(value)
    expect(result.documents).toEqual(documents)
    expect(result.application.batchId).toBeUndefined()
    expect(result.application.runs[0]).toEqual({
      ...run,
      parentRunId: undefined,
      error: undefined,
      evaluationSource: undefined,
    })
    expect(result.application.corrections).toEqual([correction])
  })

  it('accepts a real score only when it says the model produced it', () => {
    const value = applicationResponse()
    Object.assign(value.application.runs[0], { simulated: false })
    expect(accepts(value)).toBe(false)
    Object.assign(value.application.runs[0], { evaluationSource: 'qwen-langgraph' })
    expect(accepts(value)).toBe(true)
    Object.assign(value.application.runs[0], { evaluationSource: 'unknown' })
    expect(accepts(value)).toBe(false)
  })

  it.each<[string, (value: Detail) => void]>([
    ['a document that is not listed', (v) => v.application.documentIds.push('missing')],
    ['a document of another applicant', (v) => (v.documents[0].applicationId = 'other')],
    ['a run of another applicant', (v) => (v.application.runs[0].applicationId = 'other')],
    [
      'a page that does not exist',
      (v) => (v.application.runs[0].sections[0].citations[0].page = 99),
    ],
    ['criteria that are not included', (v) => (v.application.runs[0].rubricId = 'missing')],
    [
      'a correction to another run',
      (v) => v.application.corrections.push({ ...correction, runId: 'missing' }),
    ],
    ['a malformed file hash', (v) => (v.documents[0].hash = 'bad')],
    ['a missing threshold', (v) => Object.assign(v.rubrics[0], { rejectBelow: null })],
    ['a score above 100', (v) => (v.application.runs[0].overall = 101)],
    ['an unreadable date', (v) => (v.application.submittedAt = 'yesterday')],
  ])('refuses %s', (_, edit) => {
    const value = applicationResponse()
    edit(value)
    expect(accepts(value)).toBe(false)
  })
})

describe('English test check', () => {
  const report = { ...documents[0], id: 'english', type: 'english_test' as const }
  const result = {
    outcome: 'meets_requirement',
    reason: null as string | null,
    testType: 'IELTS Academic',
    testDate: '2026-02-01',
    overall: 7 as number | null,
    listening: 7.5,
    reading: 7,
    writing: 6.5,
    speaking: 7,
  }
  const check = {
    id: 'check',
    documentId: report.id,
    page: 1,
    ruleVersion: 'ielts-academic-demo-v1',
    status: 'completed',
    error: null as string | null,
    result: result as typeof result | null,
  }
  const withCheck = (changes: object) => {
    const value = applicationResponse()
    value.application.documentIds.push(report.id)
    value.documents.push(report)
    return { ...value, application: { ...value.application, englishTestCheck: changes } }
  }

  it.each([
    ['a completed check', check],
    ['a check in progress', { ...check, status: 'running', result: null }],
    ['a failed check', { ...check, status: 'failed', result: null, error: 'timeout' }],
    [
      'a check that needs a person',
      {
        ...check,
        result: { ...result, outcome: 'needs_review', reason: 'missing_bands', overall: null },
      },
    ],
  ])('accepts %s', (_, value) => expect(accepts(withCheck(value))).toBe(true))

  it.each([
    ['a band that IELTS does not use', { ...check, result: { ...result, writing: 6.1 } }],
    ['a pass without every band', { ...check, result: { ...result, overall: null } }],
    ['a review without a reason', { ...check, result: { ...result, outcome: 'needs_review' } }],
    ['a result before it is finished', { ...check, status: 'queued' }],
    ['a failure without a reason', { ...check, status: 'failed', result: null }],
    ['a result read from another document', { ...check, documentId: documents[0].id }],
  ])('refuses %s', (_, value) => expect(accepts(withCheck(value))).toBe(false))
})
