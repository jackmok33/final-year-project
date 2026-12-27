// Adapted from full-version/src/sections/dashboard/analytics/WelcomeBanner.tsx.
// Text and the action are supplied by the page instead of the template's demo copy.
import type { ReactNode } from 'react'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import CardMedia from '@mui/material/CardMedia'
import Grid from '@mui/material/Grid'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import MainCard from './MainCard'
import welcomeImage from '../assets/welcome-banner.png'
import welcomeArrow from '../assets/welcome-arrow.png'

interface Props {
  title: string
  description: string
  action?: ReactNode
}

export default function WelcomeBanner({ title, description, action }: Props) {
  const { palette } = useTheme()
  return (
    <MainCard
      border={false}
      sx={{
        // A plain background keeps the white text readable where the text spans the card.
        background: {
          xs: palette.primary.main,
          sm: `linear-gradient(250.38deg, ${palette.primary.lighter} 2.39%, ${palette.primary[200]} 24%, ${palette.primary.main} 52%, ${palette.primary.dark} 91.95%)`,
        },
      }}
    >
      <Grid container>
        <Grid size={{ xs: 12, sm: 7 }}>
          <Stack sx={{ gap: 2, p: { xs: 1, sm: 2.5 }, color: 'common.white' }}>
            <Typography variant="h2" component="h2">
              {title}
            </Typography>
            <Typography variant="h6" component="p">
              {description}
            </Typography>
            {action && <Box>{action}</Box>}
          </Stack>
        </Grid>
        <Grid sx={{ display: { xs: 'none', sm: 'block' } }} size={{ sm: 5 }}>
          <Stack
            sx={{
              height: 1,
              alignItems: 'flex-end',
              justifyContent: 'center',
              position: 'relative',
              pr: { sm: 3, md: 8 },
            }}
          >
            <CardMedia component="img" src={welcomeImage} alt="" sx={{ width: 'auto' }} />
            <Box sx={{ position: 'absolute', bottom: 0, right: '10%' }}>
              <CardMedia component="img" src={welcomeArrow} alt="" />
            </Box>
          </Stack>
        </Grid>
      </Grid>
    </MainCard>
  )
}
