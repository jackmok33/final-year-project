/** Controlled form for correcting a fact the AI read, with its source and a reason. */
import { Alert, Box, Button, InputLabel, MenuItem, Stack, TextField } from '@mui/material'
import { useId, type ReactNode } from 'react'
import { MAX_FACT_LENGTH } from '../../domain/corrections'
import type { Citation, DocumentRecord, SectionKey } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import FormActions from '../../mantis/components/FormActions'
import { ErrorNotice } from '../shared/common'

export interface CorrectionDraft {
  section: SectionKey
  /** The reading being replaced, or an empty string when the AI missed the fact. */
  original: string
  value: string
  documentId: string
  page: string
  reason: string
}

export function CorrectionForm({
  draft,
  sections,
  facts,
  documents,
  change,
  saving,
  error,
  submit,
  cancel,
  disabled,
}: {
  draft: CorrectionDraft
  sections: SectionKey[]
  facts: Citation[]
  documents: DocumentRecord[]
  change: (field: keyof CorrectionDraft, value: string) => void
  saving: boolean
  error?: unknown
  submit: () => Promise<void>
  cancel: () => void
  disabled: boolean
}) {
  const content = useContent('correctionForm')
  const fieldId = useId()
  const pages = documents.find((document) => document.id === draft.documentId)?.pages ?? 1
  function field(
    name: keyof CorrectionDraft,
    label: string,
    options: { choices?: ReactNode; helper?: string; rows?: number; number?: boolean } = {},
  ) {
    const id = `${fieldId}-${name}`
    const select = options.choices !== undefined
    // An empty choice is valid here: it means the AI missed the fact.
    const required = name !== 'original'
    return (
      <Stack sx={{ gap: 1, minWidth: 0, flex: 1 }}>
        <InputLabel id={`${id}-label`} htmlFor={id} required={required}>
          {label}
        </InputLabel>
        <TextField
          id={id}
          select={select}
          required={required}
          disabled={saving}
          type={options.number ? 'number' : 'text'}
          multiline={Boolean(options.rows)}
          minRows={options.rows}
          value={draft[name]}
          onChange={(event) => change(name, event.target.value)}
          helperText={options.helper}
          slotProps={{
            select: {
              displayEmpty: true,
              SelectDisplayProps: { 'aria-labelledby': `${id}-label ${id}` },
            },
            htmlInput: {
              ...(options.number && { min: 1, max: pages, step: 1 }),
              ...(name === 'value' && { maxLength: MAX_FACT_LENGTH }),
            },
          }}
        >
          {options.choices}
        </TextField>
      </Stack>
    )
  }
  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!disabled && !saving) void submit()
      }}
    >
      <Stack spacing={2.5}>
        <Alert severity="info">{content.correctionNotice}</Alert>
        {field('section', content.section, {
          choices: sections.map((key) => (
            <MenuItem key={key} value={key}>
              {content.sectionNames[key]}
            </MenuItem>
          )),
        })}
        {field('original', content.original, {
          choices: [
            ...facts.map((fact) => (
              <MenuItem key={fact.claim} value={fact.claim} sx={{ whiteSpace: 'normal' }}>
                {fact.claim}
              </MenuItem>
            )),
            <MenuItem key="" value="">
              {content.notListed}
            </MenuItem>,
          ],
        })}
        {field('value', content.correctedFact, { helper: content.correctedFactHelp, rows: 2 })}
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 2 }}>
          {field('documentId', content.sourceDocument, {
            choices: documents.map((document) => (
              <MenuItem key={document.id} value={document.id}>
                {document.name}
              </MenuItem>
            )),
          })}
          {field('page', content.sourcePage, { number: true })}
        </Stack>
        {field('reason', content.reasonForCorrection, { rows: 3 })}
        <ErrorNotice error={error} />
        <FormActions>
          <Button type="submit" variant="contained" disabled={disabled}>
            {content.saveReEvaluate}
          </Button>
          <Button type="button" onClick={cancel} disabled={saving}>
            {content.cancel}
          </Button>
        </FormActions>
      </Stack>
    </Box>
  )
}
