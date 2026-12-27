// Adapted from full-version/src/layout/DashboardLayout/Footer.tsx.
// The template's vendor links are replaced by text supplied by the workspace.
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'

export default function Footer({ copyright, note }: { copyright: string; note: string }) {
  return (
    <Stack
      component="footer"
      direction={{ xs: 'column', sm: 'row' }}
      sx={{
        gap: 1.5,
        alignItems: 'center',
        justifyContent: 'space-between',
        p: '24px 16px 0px',
        mt: 'auto',
      }}
    >
      <Typography variant="caption">{copyright}</Typography>
      <Typography variant="caption">{note}</Typography>
    </Stack>
  )
}
