// @vitest-environment jsdom
/** Tests for CorrectionForm.tsx. */
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { documents, run } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { CorrectionForm } from './CorrectionForm'

describe('CorrectionForm', () => {
  it('forwards every field of the draft and its submission', async () => {
    const change = vi.fn(),
      submit = vi.fn().mockResolvedValue(undefined),
      fact = run.sections[0].citations[0]
    renderPage(
      <CorrectionForm
        draft={{
          section: 'academic',
          original: fact.claim,
          value: 'University A',
          documentId: documents[0].id,
          page: '2',
          reason: 'Source checked',
        }}
        sections={['academic', 'cv']}
        facts={[fact]}
        documents={documents}
        change={change}
        saving={false}
        cancel={vi.fn()}
        submit={submit}
        disabled={false}
      />,
    )
    for (const [label, option, field, value] of [
      ['Section', 'CV & experience', 'section', 'cv'],
      ['What the AI read', 'Not listed: add a missing fact', 'original', ''],
      ['Source document', 'cv.pdf', 'documentId', documents[1].id],
    ]) {
      await userEvent.click(screen.getByRole('combobox', { name: new RegExp(label) }))
      await userEvent.click(screen.getByRole('option', { name: option }))
      expect(change).toHaveBeenLastCalledWith(field, value)
    }
    for (const [label, field, value] of [
      [/Corrected fact/, 'value', 'University B'],
      [/Source page/, 'page', '3'],
      [/Reason for correction/, 'reason', 'Verified page 3'],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
      expect(change).toHaveBeenLastCalledWith(field, value)
    }
    await userEvent.click(screen.getByRole('button', { name: 'Save & re-evaluate' }))
    expect(submit).toHaveBeenCalledOnce()
  })
})
