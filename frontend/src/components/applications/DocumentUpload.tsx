/** One labelled PDF slot (transcript, CV, references, ...) in the add-applicant form. */
import { useContent } from '../../hooks/useContent'
import CheckOutlined from '@ant-design/icons/CheckOutlined'
import FilePdfOutlined from '@ant-design/icons/FilePdfOutlined'
import UploadOutlined from '@ant-design/icons/UploadOutlined'
import { Box, Stack, Typography } from '@mui/material'
import { type DocumentType } from '../../domain/types'
import { FilePicker } from '../shared/FilePicker'
import Avatar from '../../mantis/components/Avatar'
import FilesPreview from '../../mantis/components/FilesPreview'
import MainCard from '../../mantis/components/MainCard'
export function DocumentUpload({
  type,
  documents = [],
  checking,
  disabled,
  onSelect,
  onRemove,
}: {
  type: DocumentType
  documents?: { file: File; pages: number }[]
  checking: boolean
  disabled: boolean
  onSelect: (files: File[]) => void
  onRemove: (index: number) => void
}) {
  const content = useContent('documentUpload')
  const multiple = type === 'reference'
  const picker = multiple
    ? { onSelectMany: onSelect }
    : { onSelect: (file?: File) => onSelect(file ? [file] : []) }
  return (
    <MainCard
      content={false}
      sx={{
        borderStyle: 'dashed',
        borderColor: 'divider',
        bgcolor: 'action.hover',
        p: 2,
      }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Avatar
          aria-hidden="true"
          variant="rounded"
          color={documents.length ? 'success' : 'primary'}
        >
          {documents.length ? <CheckOutlined /> : <FilePdfOutlined />}
        </Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1">{content.documentNames[type]}</Typography>
          <Typography variant="body2" color="text.secondary">
            {content.pdfMaximum20Mb}
          </Typography>
        </Box>
        <FilePicker
          label={
            checking
              ? content.checking
              : multiple
                ? content.addReferences
                : documents.length
                  ? content.replace
                  : content.choosePdf
          }
          inputLabel={content.uploadLabel(content.documentNames[type])}
          accept=".pdf,application/pdf"
          icon={<UploadOutlined aria-hidden="true" />}
          disabled={disabled}
          {...picker}
        />
      </Stack>
      <FilesPreview
        files={documents.map(({ file, pages }, index) => ({
          name: file.name,
          detail: content.pageCount(pages),
          removeLabel: multiple
            ? content.removeReference(file.name, index)
            : content.remove(content.documentNames[type]),
        }))}
        disabled={disabled}
        onRemove={onRemove}
      />
    </MainCard>
  )
}
