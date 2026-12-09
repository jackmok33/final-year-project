/** Tests for seed.ts. */
import { describe, expect, it } from 'vitest'
import type { Dataset } from '../../domain/types'
import { application, documents, rubric, run } from '../../test/fixtures'
import { sha256 } from '../files/hash'
import { addSampleCourseBatches, createSeed, simulateRun } from './seed'

const sampleIds = ['SAMPLE-CSML-01', 'SAMPLE-CSML-02', 'SAMPLE-CSML-03']

function withoutSamples(data: Dataset) {
  data.applications = data.applications.filter((a) => !sampleIds.includes(a.id))
  data.documents = data.documents.filter((d) => !sampleIds.includes(d.applicationId))
  data.batches = data.batches?.filter((b) => !b.id.startsWith('sample-csml-'))
  data.audit = data.audit.filter((event) => event.id !== 'sample-csml-batches-v2')
  return data
}

describe('createSeed', () => {
  it('builds a synthetic dataset whose PDFs match their recorded hashes', async () => {
    const { dataset, files } = await createSeed()
    expect(dataset.version).toBe(2)
    expect(dataset.applications.map((a) => a.id)).toEqual(expect.arrayContaining(sampleIds))
    expect(Object.keys(files).sort()).toEqual(dataset.documents.map((d) => d.id).sort())
    const first = dataset.documents[0]
    expect(await sha256(files[first.id])).toBe(first.hash)
  })
})

describe('addSampleCourseBatches', () => {
  it('does nothing once the sample batches are recorded as installed', async () => {
    const { dataset } = await createSeed()
    const before = structuredClone(dataset)
    expect(await addSampleCourseBatches(dataset)).toEqual({})
    expect(dataset).toEqual(before)
  })
  it('adds the sample applicants, PDFs and batches once while preserving existing records', async () => {
    const data = withoutSamples((await createSeed()).dataset)
    const existing = structuredClone(data.applications)
    const files = await addSampleCourseBatches(data)
    expect(sampleIds.every((id) => data.applications.some((a) => a.id === id))).toBe(true)
    expect(data.applications.slice(0, existing.length)).toEqual(existing)
    expect(Object.keys(files)).toContain('SAMPLE-CSML-01-transcript')
    expect(data.batches?.filter((b) => b.id.startsWith('sample-csml-'))).toHaveLength(2)
    expect(data.audit.filter((event) => event.id === 'sample-csml-batches-v2')).toHaveLength(1)
    const installed = structuredClone(data)
    expect(await addSampleCourseBatches(data)).toEqual({})
    expect(data).toEqual(installed)
  })
  it('keeps a recorded sample deletion', async () => {
    const data = withoutSamples((await createSeed()).dataset)
    data.audit.push({
      id: 'deleted',
      at: '2026-10-17T10:00:00Z',
      actor: 'tutor-a',
      action: 'Delete application and documents',
      target: sampleIds[0],
    })
    await addSampleCourseBatches(data)
    expect(data.applications.some((a) => a.id === sampleIds[0])).toBe(false)
    expect(data.applications.some((a) => a.id === sampleIds[1])).toBe(true)
  })
  it('preserves a conflicting user record at a reserved sample reference', async () => {
    const data = withoutSamples((await createSeed()).dataset)
    data.applications.push({
      ...structuredClone(data.applications[0]),
      id: sampleIds[0],
      fixture: undefined,
    })
    const before = structuredClone(data)
    expect(await addSampleCourseBatches(data)).toEqual({})
    expect(data).toEqual(before)
  })
  it.each(['name', 'owner'] as const)(
    'does not add examples to a course with an edited %s',
    async (field) => {
      const data = withoutSamples((await createSeed()).dataset)
      if (field === 'name') data.programmes[0].name = 'My private course'
      else data.programmes[0].createdBy = 'tutor-b'
      const before = structuredClone(data)
      expect(await addSampleCourseBatches(data)).toEqual({})
      expect(data).toEqual(before)
    },
  )
})
describe('Existing module behaviour', () => {
  describe('honest synthetic assessment fixtures', () => {
    it.each([false, true])(
      'keeps references unassessed even for a known fixture (source present: %s)',
      (present) => {
        const sources = present
          ? [...documents, { ...documents[0], id: 'reference', type: 'reference' as const }]
          : documents
        const criteria = {
          ...rubric,
          weights: { academic: 40, cv: 25, statement: 25, references: 10 },
        }
        const result = simulateRun(
          { ...application, fixture: 'offer' },
          sources,
          criteria,
          74,
          true,
        )
        expect(result.sections.find((s) => s.key === 'references')).toMatchObject({
          score: null,
          citations: [],
        })
        expect(result.overall).toBeNull()
        expect(result.recommendation).toBe('Further review')
        expect(result.flags).toContainEqual(
          expect.objectContaining({ code: 'REFERENCES_UNASSESSED' }),
        )
        expect(result.justification.summary).toContain('References have not been assessed')
      },
    )
    it('does not require an assessment for a zero-weight reference section', () => {
      const criteria = { ...rubric, weights: { ...rubric.weights, references: 0 } }
      const result = simulateRun(
        { ...application, fixture: 'offer' },
        documents,
        criteria,
        74,
        true,
      )
      expect(result.overall).toBe(88.5)
      expect(result.sections.find((s) => s.key === 'references')!.score).toBeNull()
      expect(result.flags.some((f) => f.code === 'REFERENCES_UNASSESSED')).toBe(false)
    })
    it.each(['offer', 'reject', 'review'] as const)(
      'makes the %s fixture traceable to its rubric and source pages',
      (fixture) => {
        const result = simulateRun({ ...application, fixture }, documents, rubric, 74, true)
        expect(result.rubricId).toBe(rubric.id)
        expect(result.parentRunId).toBe(run.id)
        expect(result.status).toBe('queued')
        expect(result.justification.citations).toHaveLength(3)
        expect(result.justification.citations[0].page).toBe(2)
        expect(result.overall).not.toBeNull()
        expect(result.recommendation).toBe(
          fixture === 'offer' ? 'Offer' : fixture === 'reject' ? 'Reject' : 'Further review',
        )
      },
    )
    it('never fabricates scores/citations for user uploads or unsupported correction values', () => {
      for (const app of [{ ...application, fixture: undefined }, application]) {
        const result = simulateRun(app, documents, rubric, 79, true)
        expect(result.overall).toBeNull()
        expect(result.sections.every((s) => s.score === null && !s.citations.length)).toBe(true)
        expect(result.flags).toContainEqual(
          expect.objectContaining({ code: 'BACKEND_UNAVAILABLE', critical: true }),
        )
        expect(result.recommendation).toBe('Further review')
      }
    })
    it('preserves a grade mismatch as an unresolved concern even for a high score', () => {
      const result = simulateRun(
        { ...application, fixture: 'review' },
        documents,
        { ...rubric, offerFrom: 95 },
        71,
        true,
      )
      expect(result.flags).toContainEqual(expect.objectContaining({ code: 'GRADE_MISMATCH' }))
      expect(result.justification.summary).toContain('cannot resolve this critical contradiction')
      expect(result.recommendation).toBe('Further review')
    })
    it('withholds the overall score if required evidence is missing', () => {
      const result = simulateRun(
        { ...application, fixture: 'missing' },
        documents.slice(0, 2),
        rubric,
        74,
        true,
      )
      expect(result.overall).toBeNull()
      expect(result.sections[2].score).toBeNull()
      expect(result.justification.summary).toContain('required document is missing')
      expect(result.flags).toContainEqual(expect.objectContaining({ code: 'MISSING_DOCUMENT' }))
    })
    it('supports simulated service recovery without treating the failed run as successful', () => {
      const failed = simulateRun(
        { ...application, fixture: 'failed' },
        documents,
        rubric,
        74,
        false,
      )
      expect(failed.error).toBe('MODEL_UNAVAILABLE')
      expect(failed.overall).toBeNull()
      const recovered = simulateRun(
        { ...application, fixture: 'failed' },
        documents,
        rubric,
        74,
        true,
      )
      expect(recovered.error).toBeUndefined()
      expect(recovered.overall).not.toBeNull()
    })
  })
})
