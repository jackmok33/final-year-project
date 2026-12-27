/** Programmes landing page: programme/intake cards and Add Programme. */
import PlusOutlined from '@ant-design/icons/PlusOutlined'
import { Alert, Button } from '@mui/material'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PROGRAMMES_PATH, programmePath } from '../../app/paths'
import { useApplicationsQuery, useCommandMutation, useProgrammeIntakesQuery } from '../../app/api'
import { useWorkspace } from '../../hooks/useWorkspace'
import { ErrorNotice, Loading, Page } from '../../components/shared/common'
import { CreateWorkspaceDialog } from '../../components/workspace/CreateWorkspaceDialog'
import { ModuleCard, ModuleCards } from '../../components/workspace/ModuleCards'
import { useContent } from '../../hooks/useContent'
import WelcomeBanner from '../../mantis/components/WelcomeBanner'
import { summarizeApplications } from '../../domain/applicationSummary'
import { applicationIntakeYear, intakeYears } from '../../domain/intakes'
import type { Programme } from '../../domain/types'
import { normalizeCourseName } from '../../domain/courseName'
import { useIsMounted } from '../../hooks/useIsMounted'

export function ModulesPage() {
  const content = useContent('modulesPage')
  const { user, programmes, isLoading, error } = useWorkspace()
  const { data: intakes } = useProgrammeIntakesQuery()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [saveError, setSaveError] = useState<unknown>()
  const [command, { isLoading: saving }] = useCommandMutation()
  const navigate = useNavigate()
  const isMounted = useIsMounted()
  const normalizedName = normalizeCourseName(name)
  async function createWorkspace() {
    if (saving || !normalizedName) return
    setSaveError(undefined)
    try {
      const { id } = await command({ op: 'workspace', name: normalizedName }).unwrap()
      if (isMounted() && id) {
        setOpen(false)
        navigate(programmePath(id))
      }
    } catch (error) {
      if (isMounted()) setSaveError(error)
    }
  }
  if (isLoading) return <Loading />
  return (
    <Page
      title={content.title}
      breadcrumbs={[{ title: content.title, to: PROGRAMMES_PATH }]}
      actions={
        <Button
          variant="contained"
          startIcon={<PlusOutlined aria-hidden="true" />}
          onClick={() => {
            setName('')
            setSaveError(undefined)
            setOpen(true)
          }}
        >
          {content.addCourse}
        </Button>
      }
    >
      <ErrorNotice error={error} />
      {!error && (
        <WelcomeBanner
          title={content.welcome(user?.name ?? '')}
          description={content.welcomeDescription}
        />
      )}
      {!error && !programmes.length && <Alert severity="info">{content.empty}</Alert>}
      <ModuleCards>
        {programmes.map((programme) => (
          <ProgrammeCard
            key={programme.id}
            programme={programme}
            years={intakes?.find((item) => item.programmeId === programme.id)?.years}
          />
        ))}
      </ModuleCards>
      <CreateWorkspaceDialog
        open={open}
        name={name}
        valid={!!normalizedName}
        saving={saving}
        error={saveError}
        onNameChange={(value) => {
          setName(value)
          setSaveError(undefined)
        }}
        onClose={() => setOpen(false)}
        onSubmit={() => void createWorkspace()}
      />
    </Page>
  )
}

// Each card reads its own programme so one unavailable programme cannot blank the others.
function ProgrammeCard({ programme, years }: { programme: Programme; years?: string[] }) {
  const { currentData, isLoading } = useApplicationsQuery(programme.id)
  const applications = currentData?.filter((item) => item.programmeId === programme.id)
  const visibleYears = years ?? intakeYears(programme, [])
  return (
    <ModuleCard
      module={programme}
      years={visibleYears}
      loading={isLoading}
      summary={applications && summarizeApplications(applications)}
      summaries={
        applications &&
        Object.fromEntries(
          visibleYears.map((year) => [
            year,
            summarizeApplications(
              applications.filter((item) => applicationIntakeYear(item, programme) === year),
            ),
          ]),
        )
      }
    />
  )
}
