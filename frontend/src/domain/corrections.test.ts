/** Tests for corrections.ts. */
import { describe, expect, it } from 'vitest'
import { correction, run } from '../test/fixtures'
import { correctableFacts, currentCorrections, flagSection } from './corrections'

describe('tutor corrections', () => {
  it('drops a correction once a later one replaces it in the same section', () => {
    const first = { ...correction, id: 'first', original: '65%', value: '72%' }
    const second = { ...correction, id: 'second', original: '72%', value: '74%' }
    const elsewhere = { ...second, id: 'cv', section: 'cv' as const }
    expect(currentCorrections([first, elsewhere]).map((item) => item.id)).toEqual(['first', 'cv'])
    expect(currentCorrections([first, second]).map((item) => item.id)).toEqual(['second'])
  })
  it('lists each fact in a section once, including facts a tutor added', () => {
    const claim = run.sections[0].citations[0].claim
    expect(correctableFacts(run, [], 'references')).toEqual([])
    expect(correctableFacts(run, [], 'academic').map((fact) => fact.claim)).toEqual([claim])
    const facts = correctableFacts(run, [correction, correction], 'academic')
    expect(facts.map((fact) => fact.claim)).toEqual([claim, correction.value])
  })
  it('links only flags about a section to a correction', () => {
    expect(flagSection('GRADE_MISMATCH')).toBe('academic')
    expect(flagSection('ACADEMIC_REQUIREMENT')).toBe('academic')
    expect(flagSection('REFERENCES_NEEDS_REVIEW')).toBe('references')
    expect(flagSection('CV_PAGES_UNREAD')).toBe('cv')
    expect(flagSection('ACADEMIC_GRADE_UNCONFIRMED')).toBe('academic')
    expect(flagSection('ENGLISH_NEEDS_REVIEW')).toBeUndefined()
    expect(flagSection('SUMMARY_NEEDS_REVIEW')).toBeUndefined()
  })
})
