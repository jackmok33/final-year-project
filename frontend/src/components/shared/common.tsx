/** Small shared building blocks: Card, Page, Status chip, Loading, ErrorNotice, TwoColumns, Confirm. */
import DeleteFilled from '@ant-design/icons/DeleteFilled'
import Avatar from '../../mantis/components/Avatar'
import { useContent } from '../../hooks/useContent'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { errorMessage } from '../../services/errors'
import MainCard, { type MainCardProps } from '../../mantis/components/MainCard'
import CircularWithPath from '../../mantis/components/CircularWithPath'
import Breadcrumbs, { type BreadcrumbLink } from '../../mantis/components/Breadcrumbs'
export function Card({
  title,
  children,
  sx,
}: {
  title?: string
  children: ReactNode
  sx?: MainCardProps['sx']
}) {
  return (
    <MainCard title={title} sx={[{ minWidth: 0 }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}>
      <Stack spacing={2.5}>{children}</Stack>
    </MainCard>
  )
}
export function Page({
  title,
  subtitle,
  actions,
  breadcrumbs,
  children,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  breadcrumbs?: BreadcrumbLink[]
  children: ReactNode
}) {
  const content = useContent('common')
  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: 'flex',
          alignItems: { xs: 'stretch', md: 'flex-end' },
          justifyContent: 'space-between',
          flexDirection: { xs: 'column', md: 'row' },
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {breadcrumbs?.length ? (
            <Breadcrumbs links={breadcrumbs} label={content.breadcrumbNavigation} />
          ) : (
            <Typography variant="h2" component="h1">
              {title}
            </Typography>
          )}
          {subtitle && (
            <Typography color="text.secondary" sx={{ mt: 0.75 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && (
          <Stack
            direction="row"
            sx={{ flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1, flexShrink: 0 }}
          >
            {actions}
          </Stack>
        )}
      </Box>
      {children}
    </Stack>
  )
}
export function Status({ label }: { label: string }) {
  const content = useContent('common')
  const labels = content.statusLabels
  const displayLabel = Object.hasOwn(labels, label) ? labels[label as keyof typeof labels] : label
  const color =
    /Offer|Unconditional|completed|Available|Active|Valid|^Ready$/i.test(label) &&
    !/Unavailable|Inactive|Invalid/i.test(label)
      ? 'success'
      : /Reject|failed|Unavailable|Critical|Invalid/i.test(label)
        ? 'error'
        : /review|running|queued|Missing/i.test(label)
          ? 'warning'
          : /Conditional/i.test(label)
            ? 'info'
            : 'default'
  return (
    <Chip label={displayLabel} color={color} variant="combined" sx={{ alignSelf: 'flex-start' }} />
  )
}
export function Loading() {
  const content = useContent('common')
  return (
    <Stack sx={{ p: 5, alignItems: 'center' }}>
      <CircularWithPath size={28} aria-label={content.loadingLabel} />
      <Typography sx={{ mt: 2 }}>{content.loadingMessage}</Typography>
    </Stack>
  )
}
export function ErrorNotice({ error }: { error: unknown }) {
  return error ? <Alert severity="error">{errorMessage(error)}</Alert> : null
}
export function TwoColumns({ children, equal = false }: { children: ReactNode; equal?: boolean }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: '1fr',
          lg: equal ? '1fr 1fr' : 'minmax(0, 1.85fr) minmax(280px, 1fr)',
        },
        gap: 3,
        alignItems: 'start',
      }}
    >
      {children}
    </Box>
  )
}
export function Confirm({
  open,
  title,
  children,
  onClose,
  onConfirm,
  busy,
  destructive,
  disabled,
}: {
  open: boolean
  title: string
  children: ReactNode
  onClose: () => void
  onConfirm: () => void
  busy?: boolean
  destructive?: boolean
  disabled?: boolean
}) {
  const content = useContent('common')
  // Destructive steps use the template's centred delete alert.
  if (destructive)
    return (
      <Dialog
        open={open}
        onClose={busy ? undefined : onClose}
        aria-labelledby="confirm-title"
        fullWidth
        maxWidth="xs"
      >
        <DialogContent sx={{ mt: 2, my: 1 }}>
          <Stack sx={{ gap: 3.5, alignItems: 'center' }}>
            <Avatar
              aria-hidden="true"
              color="error"
              sx={{ width: 72, height: 72, fontSize: '1.75rem' }}
            >
              <DeleteFilled />
            </Avatar>
            <Stack sx={{ gap: 2, textAlign: 'center' }}>
              <Typography id="confirm-title" variant="h4" component="h2">
                {title}
              </Typography>
              {children}
            </Stack>
            <Stack direction="row" sx={{ gap: 2, width: 1 }}>
              <Button
                fullWidth
                color="secondary"
                variant="outlined"
                onClick={onClose}
                disabled={busy}
              >
                {content.cancel}
              </Button>
              <Button
                fullWidth
                color="error"
                variant="contained"
                onClick={onConfirm}
                disabled={busy || disabled}
              >
                {busy ? content.saving : content.confirm}
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      </Dialog>
    )
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      aria-labelledby="confirm-title"
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id="confirm-title">{title}</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 1 }}>{children}</Box>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          {content.cancel}
        </Button>
        <Button variant="contained" onClick={onConfirm} disabled={busy || disabled}>
          {busy ? content.saving : content.confirm}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
