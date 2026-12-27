/** Applications / Offers / Pending reviews cards shared by the intake and queue screens. */
import CheckCircleOutlined from '@ant-design/icons/CheckCircleOutlined'
import ClockCircleOutlined from '@ant-design/icons/ClockCircleOutlined'
import CloseCircleOutlined from '@ant-design/icons/CloseCircleOutlined'
import FileTextOutlined from '@ant-design/icons/FileTextOutlined'
import type { ApplicationSummary } from '../../domain/applicationSummary'
import { useContent } from '../../hooks/useContent'
import { SummaryCards } from './SummaryCards'

export function ApplicationSummaryCards({
  summary,
  totalHint,
}: {
  summary: ApplicationSummary
  totalHint: string
}) {
  const content = useContent('applicationSummaryCards')
  return (
    <SummaryCards
      items={[
        {
          label: content.total,
          value: summary.total,
          hint: totalHint,
          icon: <FileTextOutlined />,
          color: 'primary',
        },
        {
          label: content.offers,
          value: summary.offers,
          hint: content.offersHint,
          icon: <CheckCircleOutlined />,
          color: 'success',
        },
        {
          label: content.rejected,
          value: summary.reject,
          hint: content.rejectedHint,
          icon: <CloseCircleOutlined />,
          color: 'error',
        },
        {
          label: content.pending,
          value: summary.pending,
          hint: content.pendingHint,
          icon: <ClockCircleOutlined />,
          color: 'warning',
        },
      ]}
    />
  )
}
