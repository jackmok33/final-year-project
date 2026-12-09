/** Short guidance text shown beside the add-applicant form. */
import { useContent } from '../../hooks/useContent'
import { Typography } from '@mui/material'
import { Card } from '../shared/common'

export function UploadGuidance() {
  const content = useContent('uploadGuidance')
  return (
    <Card title={content.beforeYouSubmit}>
      <Typography>{content.documentGuidance}</Typography>
      <Typography variant="body2" color="text.secondary">
        {content.storageNotice}
      </Typography>
    </Card>
  )
}
