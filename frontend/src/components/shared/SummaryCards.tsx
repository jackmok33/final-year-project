/** Row of labelled statistic cards (counts shown above tables). */
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import AnalyticEcommerce from '../../mantis/components/AnalyticEcommerce'
import type { ColorProps } from '../../mantis/types'

export interface SummaryItem {
  label: string
  value: string | number
  hint?: string
  icon?: ReactNode
  color?: ColorProps
}

export function SummaryCards({ items }: { items: SummaryItem[] }) {
  const columns = Math.max(1, Math.min(items.length, 4))
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'repeat(2, minmax(0, 1fr))',
          md: `repeat(${columns}, minmax(0, 1fr))`,
        },
        gap: { xs: 2, md: 2.75 },
      }}
    >
      {items.map(({ label, value, hint, icon, color }) => (
        <AnalyticEcommerce
          key={label}
          title={label}
          count={value}
          extra={hint}
          icon={icon}
          color={color}
        />
      ))}
    </Box>
  )
}
