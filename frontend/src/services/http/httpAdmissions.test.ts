// @vitest-environment jsdom
/** Tests for httpAdmissions.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { application, documents, programme, rubric, tutor } from '../../test/fixtures'
import { serverResponses } from '../../test/responseFixtures'
import { setCurrentAccountId } from './backendSession'
import { httpAdmissionsService as service } from './httpAdmissions'
import { uploads, archives } from '../files/fileStaging'
import { readApplicantArchive } from '../files/zip'
vi.mock('../files/zip', () => ({ readApplicantArchive: vi.fn() }))
/** Answer each path like the server; anything unknown is a missing record. */
function serve(paths = serverResponses()) {
  vi.mocked(fetch).mockImplementation(async (url) => {
    const path = String(url).replace('/api/v1', '')
    return path in paths
      ? Response.json(paths[path])
      : Response.json({ detail: { message: 'Not found.' } }, { status: 404 })
  })
}
const requested = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url))
beforeEach(() => {
  setCurrentAccountId(undefined)
  setCurrentAccountId(tutor.id)
  vi.stubEnv('VITE_API_BASE_URL', '')
  vi.stubGlobal('fetch', vi.fn())
  serve()
})
afterEach(() => {
  setCurrentAccountId(undefined)
  uploads.clear()
  archives.clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
describe('HTTP admissions adapter', () => {
  it('reports an ended session', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 401 }))
    await expect(service.originalDocument('doc', tutor.id)).rejects.toThrow(
      'Your session has ended. Sign in again.',
    )
  })
  it('asks only for what a query needs, and shares a request already on its way', async () => {
    const [programmes, intakes] = await Promise.all([
      service.query({ op: 'programmes' }, tutor.id),
      service.query({ op: 'programmeIntakes' }, tutor.id),
    ])
    expect(programmes).toMatchObject([programme])
    expect(intakes).toEqual([
      { programmeId: programme.id, years: [programme.year, '2025 / 26', '2024 / 25'] },
    ])
    expect(requested()).toEqual(['/api/v1/programmes'])
    await service.query({ op: 'programmes' }, tutor.id)
    expect(requested()).toHaveLength(2)
  })
  it.each([
    [{ op: 'me' }, { id: tutor.id }],
    [
      { op: 'application', id: application.id },
      { application: { id: application.id }, documents },
    ],
    [
      { op: 'rubrics', programmeId: programme.id },
      { rubrics: [rubric], activeId: rubric.id },
    ],
    [
      { op: 'applications', programmeId: programme.id },
      [{ id: application.id, documentTypes: ['transcript', 'cv', 'statement'] }],
    ],
    [
      { op: 'batch', id: 'batch-1' },
      { id: 'batch-1', sequence: 1 },
    ],
    [
      { op: 'batches', programmeId: programme.id, intakeYear: '26 / 27' },
      [{ id: 'batch-1', sequence: 1, applicantCount: 1, pendingReviewCount: 1 }],
    ],
    [{ op: 'serviceStatus' }, { model: 'available', worker: 'idle' }],
  ] as const)('reads %j', async (query, expected) => {
    expect(await service.query(query, tutor.id)).toMatchObject(expected)
  })
  it('lists accounts for an administrator', async () => {
    const account = serverResponses()['/me']
    serve({ '/accounts': [account] })
    expect(await service.query({ op: 'users' }, tutor.id)).toEqual([account])
  })
  it('requires a session, and reports missing records and unexpected responses', async () => {
    await expect(service.query({ op: 'me' }, null)).rejects.toThrow('Sign in')
    await expect(service.query({ op: 'application', id: 'missing' }, tutor.id)).rejects.toThrow(
      'Not found.',
    )
    serve({ '/me': { id: tutor.id } })
    await expect(service.query({ op: 'me' }, tutor.id)).rejects.toThrow('unexpected response')
  })
  it('does not reuse a read that started before a save', async () => {
    let finish!: (response: Response) => void
    vi.mocked(fetch).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const before = service.query({ op: 'me' }, tutor.id)
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({}))
    await service.command({ op: 'evaluate', id: 'a' }, tutor.id)
    await service.query({ op: 'me' }, tutor.id)
    expect(requested().filter((path) => path.endsWith('/me'))).toHaveLength(2)
    finish(Response.json(serverResponses()['/me']))
    await before
  })
  it.each([
    [{ op: 'workspace', name: 'Course' }, '/programmes', 'POST'],
    [{ op: 'rubric', rubric }, '/programmes/programme-1/criteria', 'PUT'],
    [{ op: 'user', user: tutor }, '/accounts/tutor-a', 'PUT'],
    [{ op: 'user', user: { ...tutor, id: '' } }, '/accounts', 'POST'],
    [{ op: 'approveUser', id: 'u' }, '/accounts/u/approval', 'POST'],
    [{ op: 'rejectUser', id: 'u' }, '/accounts/u/approval', 'DELETE'],
    [{ op: 'deleteApplicant', id: 'a', confirmed: true }, '/applications/a', 'DELETE'],
    [{ op: 'evaluate', id: 'a' }, '/applications/a/evaluations', 'POST'],
    [
      { op: 'decide', id: 'a', runId: 'r', outcome: 'Conditional', reason: 'reviewed' },
      '/applications/a/decisions',
      'POST',
    ],
    [
      {
        op: 'correct',
        id: 'a',
        runId: 'r',
        section: 'cv',
        original: null,
        value: 'Prize',
        reason: 'source',
        documentId: 'd',
        page: 1,
      },
      '/applications/a/corrections',
      'POST',
    ],
  ] as const)('maps %j to a server command', async (command, path, method) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ id: 'saved' }))
    expect(await service.command(command, tutor.id)).toEqual({ id: 'saved' })
    expect(fetch).toHaveBeenCalledWith('/api/v1' + path, expect.objectContaining({ method }))
  })
  it('returns an issued temporary password once and rejects a reply without one', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ id: 'u', temporaryPassword: 'once' }))
    const command = { op: 'issuePassword', id: 'u' } as const
    expect(await service.command(command, tutor.id)).toEqual({ id: 'u', temporaryPassword: 'once' })
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/accounts/u/temporary-password',
      expect.objectContaining({ method: 'POST' }),
    )
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ id: 'u' }))
    await expect(service.command(command, tutor.id)).rejects.toThrow('invalid save')
  })
  it('sends staged PDF originals and a manifest, using the default intake if omitted', async () => {
    uploads.set('file', new File(['PDF'], 'cv.pdf', { type: 'application/pdf' }))
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json(serverResponses()['/programmes']))
      .mockResolvedValueOnce(Response.json({ id: 'new', batchId: 'b' }))
    await service.command(
      {
        op: 'create',
        candidate: 'candidate',
        programmeId: programme.id,
        batchId: 'b',
        uploads: [{ id: 'file', type: 'cv' }],
      },
      tutor.id,
    )
    const form = vi.mocked(fetch).mock.calls[1][1]!.body as FormData
    expect(JSON.parse(String(form.get('manifest')))).toEqual({
      candidate: 'candidate',
      intakeYear: programme.year,
      batchId: 'b',
      documents: [{ type: 'cv', fileIndex: 0 }],
    })
    expect(form.get('file')).toBeInstanceOf(File)
    await expect(
      service.command(
        {
          op: 'create',
          candidate: 'a',
          programmeId: programme.id,
          uploads: [{ id: 'missing', type: 'cv' }],
        },
        tutor.id,
      ),
    ).rejects.toThrow('Select the PDF')
  })
  it('resolves ZIP files to applicant parts', async () => {
    const command = {
      op: 'importBatch',
      programmeId: programme.id,
      intakeYear: programme.year,
      archiveId: 'z',
    } as const
    await expect(service.command(command, tutor.id)).rejects.toThrow('Select the ZIP')
    archives.set('z', new File(['zip'], 'batch.zip'))
    vi.mocked(readApplicantArchive).mockResolvedValue([
      { candidate: 'A', documents: [{ type: 'reference', file: new File(['pdf'], 'ref.pdf') }] },
    ])
    vi.mocked(fetch).mockResolvedValue(Response.json({ id: 'b', batchId: 'b' }))
    await service.command(command, tutor.id)
    const form = vi.mocked(fetch).mock.calls[0][1]!.body as FormData
    expect(JSON.parse(String(form.get('manifest'))).applications[0].documents).toEqual([
      { type: 'reference', fileIndex: 0 },
    ])
  })
  it.each([null, [], { id: 1 }, { batchId: 1 }, { temporaryPassword: 1 }])(
    'rejects invalid save result %j',
    async (result) => {
      vi.mocked(fetch).mockResolvedValue(Response.json(result))
      await expect(service.command({ op: 'evaluate', id: 'a' }, tutor.id)).rejects.toThrow(
        'invalid save',
      )
    },
  )
  it('downloads authenticated PDF bytes and rejects non-PDF responses', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('PDF', { headers: { 'content-type': 'application/pdf' } }),
    )
    expect((await service.originalDocument('d', tutor.id)).size).toBe(3)
    vi.mocked(fetch).mockResolvedValue(Response.json({}))
    await expect(service.originalDocument('d', tutor.id)).rejects.toThrow('did not return a PDF')
  })
  it('rejects late results after an account switch', async () => {
    let resolve!: (r: Response) => void
    vi.mocked(fetch).mockReturnValue(
      new Promise((r) => {
        resolve = r
      }),
    )
    const query = service.query({ op: 'me' }, tutor.id)
    setCurrentAccountId('other')
    resolve(Response.json(serverResponses()['/me']))
    await expect(query).rejects.toThrow('account has changed')
    setCurrentAccountId(tutor.id)
    vi.mocked(fetch).mockReturnValue(
      new Promise((r) => {
        resolve = r
      }),
    )
    const command = service.command({ op: 'evaluate', id: 'a' }, tutor.id)
    setCurrentAccountId(undefined)
    resolve(Response.json({}))
    await expect(command).rejects.toThrow('Sign in')
  })
})
