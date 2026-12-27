// Adapted from Mantis 4.0.1 full-version/src/components/@extended/Breadcrumbs.tsx:
// the custom-links trail with the template's page title underneath, using React
// Router links supplied by each page instead of the navigation-menu lookup.
import MuiBreadcrumbs from '@mui/material/Breadcrumbs'
import Grid from '@mui/material/Grid'
import Typography from '@mui/material/Typography'
import HomeOutlined from '@ant-design/icons/HomeOutlined'
import { Link as RouterLink } from 'react-router-dom'
import MainCard from './MainCard'

export interface BreadcrumbLink {
  title: string
  to: string
}

export interface BreadcrumbsProps {
  links: BreadcrumbLink[]
  label: string
}

export default function Breadcrumbs({ links, label }: BreadcrumbsProps) {
  return (
    <MainCard
      border={false}
      content={false}
      shadow="none"
      sx={{ bgcolor: 'inherit', backgroundImage: 'none' }}
    >
      <Grid
        container
        spacing={1}
        sx={{ flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'flex-start' }}
      >
        <Grid>
          <MuiBreadcrumbs aria-label={label} maxItems={8} separator="/">
            {links.map((link, index) => {
              const current = index === links.length - 1
              return (
                <Typography
                  key={index}
                  component={RouterLink}
                  to={link.to}
                  variant={current ? 'subtitle1' : 'h6'}
                  color={current ? 'textPrimary' : 'textSecondary'}
                  aria-current={current ? 'page' : undefined}
                  sx={{ textDecoration: 'none' }}
                >
                  {index === 0 && (
                    <HomeOutlined aria-hidden="true" style={{ marginRight: 6, fontSize: '1rem' }} />
                  )}
                  {link.title}
                </Typography>
              )
            })}
          </MuiBreadcrumbs>
        </Grid>
        <Grid sx={{ mt: 0.25 }}>
          <Typography variant="h2" component="h1" sx={{ overflowWrap: 'anywhere' }}>
            {links.at(-1)?.title}
          </Typography>
        </Grid>
      </Grid>
    </MainCard>
  )
}
