// Adapted from the list branch of full-version/src/components/third-party/dropzone/FilesPreview.tsx.
// Rows are supplied by the caller, which owns the files and the removal labels.
import CloseCircleFilled from '@ant-design/icons/CloseCircleFilled'
import FileFilled from '@ant-design/icons/FileFilled'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemText from '@mui/material/ListItemText'
import IconButton from './IconButton'

export interface PreviewFile {
  name: string
  detail: string
  removeLabel: string
}

export default function FilesPreview({
  files,
  disabled,
  onRemove,
}: {
  files: PreviewFile[]
  disabled?: boolean
  onRemove: (index: number) => void
}) {
  if (!files.length) return null
  return (
    <List disablePadding sx={{ mt: 1 }}>
      {files.map((file, index) => (
        <ListItem
          key={index}
          sx={{
            my: 1,
            px: 2,
            py: 0.75,
            gap: 1.5,
            borderRadius: 0.75,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <FileFilled aria-hidden="true" style={{ fontSize: '1.15rem' }} />
          <ListItemText
            primary={file.name}
            secondary={file.detail}
            slotProps={{
              primary: { variant: 'subtitle2', sx: { overflowWrap: 'anywhere' } },
              secondary: { variant: 'caption' },
            }}
          />
          <IconButton
            color="error"
            edge="end"
            size="small"
            aria-label={file.removeLabel}
            disabled={disabled}
            onClick={() => onRemove(index)}
          >
            <CloseCircleFilled aria-hidden="true" style={{ fontSize: '1rem' }} />
          </IconButton>
        </ListItem>
      ))}
    </List>
  )
}
