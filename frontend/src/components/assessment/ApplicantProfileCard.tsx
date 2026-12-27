/** Applicant profile card beside the review tabs: identity, application facts and the review summary. */
import BankOutlined from '@ant-design/icons/BankOutlined'
import CalendarOutlined from '@ant-design/icons/CalendarOutlined'
import FileTextOutlined from '@ant-design/icons/FileTextOutlined'
import IdcardOutlined from '@ant-design/icons/IdcardOutlined'
import { Divider, List, ListItem, ListItemIcon, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'
import { displayTime } from '../shared/files'
import { initials } from '../shared/initials'

export function ApplicantProfileCard({
  applicationId,
  name,
  studentId,
  university,
  submittedAt,
  documentCount,
  children,
}: {
  applicationId: string
  name: string
  studentId: string
  university: string
  submittedAt: string
  documentCount: number
  children: ReactNode
}) {
  const content = useContent('applicantProfileCard')
  const facts = [
    { key: 'id', icon: <IdcardOutlined />, label: content.application, value: applicationId },
    ...(university
      ? [{ key: 'uni', icon: <BankOutlined />, label: content.university, value: university }]
      : []),
    {
      key: 'submitted',
      icon: <CalendarOutlined />,
      label: content.submitted,
      value: displayTime(submittedAt),
    },
    {
      key: 'documents',
      icon: <FileTextOutlined />,
      label: content.documents,
      value: String(documentCount),
    },
  ]
  return (
    <MainCard sx={{ minWidth: 0 }}>
      <Stack spacing={2.5}>
        <Stack sx={{ alignItems: 'center', textAlign: 'center', gap: 0.5 }}>
          <Avatar aria-hidden="true" size="xl" sx={{ mb: 1 }}>
            {initials(name)}
          </Avatar>
          <Typography variant="h5" component="p" sx={{ overflowWrap: 'anywhere' }}>
            {name}
          </Typography>
          {studentId !== name && (
            <Typography color="text.secondary">{content.studentId(studentId)}</Typography>
          )}
        </Stack>
        <Divider />
        {children}
        <Divider />
        <List
          disablePadding
          aria-label={content.details}
          sx={{ '& .MuiListItemIcon-root': { minWidth: 28, color: 'text.secondary' } }}
        >
          {facts.map((fact) => (
            <ListItem key={fact.key} disableGutters sx={{ py: 0.75, gap: 1 }}>
              <ListItemIcon aria-hidden="true">{fact.icon}</ListItemIcon>
              <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
                {fact.label}
              </Typography>
              <Typography variant="body2" sx={{ textAlign: 'right', overflowWrap: 'anywhere' }}>
                {fact.value}
              </Typography>
            </ListItem>
          ))}
        </List>
      </Stack>
    </MainCard>
  )
}
