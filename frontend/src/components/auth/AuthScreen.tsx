/** Shared frame for signed-out screens: background, product title, card and footer help. */
import { Box, Link, Stack, Typography } from '@mui/material'
import { useState, type ReactNode } from 'react'
import { useContent } from '../../hooks/useContent'
import AuthBackground from '../../mantis/components/AuthBackground'
import AuthCard from '../../mantis/components/AuthCard'
import { HelpDialog } from './HelpDialog'
import { SignInIntro } from './SignInIntro'

export function AuthScreen({ children }: { children: ReactNode }) {
  const content = useContent('authScreen')
  const [help, setHelp] = useState<'about' | 'terms'>()
  return (
    <Box
      sx={{
        minHeight: '100vh',
        position: 'relative',
        zIndex: 0,
        overflow: 'hidden',
        bgcolor: 'background.default',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <AuthBackground />
      <Box sx={{ px: 3, pt: 3 }}>
        <SignInIntro />
      </Box>
      <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', px: 2, py: 5 }}>
        <AuthCard sx={{ width: '100%', maxWidth: 475 }}>{children}</AuthCard>
      </Box>
      <Stack
        component="footer"
        direction={{ xs: 'column', sm: 'row' }}
        sx={{ justifyContent: 'space-between', gap: 2, p: 3 }}
      >
        <Typography variant="body2" color="text.secondary">
          {content.copyright}
        </Typography>
        <Stack direction="row" spacing={3}>
          <Link component="button" color="text.secondary" onClick={() => setHelp('terms')}>
            {content.terms}
          </Link>
          <Link component="button" color="text.secondary" onClick={() => setHelp('about')}>
            {content.about}
          </Link>
        </Stack>
      </Stack>
      <HelpDialog
        open={!!help}
        title={help === 'terms' ? content.terms : content.about}
        onClose={() => setHelp(undefined)}
      >
        {help === 'terms' ? content.termsDescription : content.aboutDescription}
      </HelpDialog>
    </Box>
  )
}
