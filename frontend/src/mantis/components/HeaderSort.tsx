// Adapted from full-version/src/components/third-party/react-table/HeaderSort.tsx.
// The caret pair only: sorting state and the accessible control belong to the table.
import Stack from '@mui/material/Stack'
import CaretDownOutlined from '@ant-design/icons/CaretDownOutlined'
import CaretUpOutlined from '@ant-design/icons/CaretUpOutlined'

export default function HeaderSort({ direction }: { direction?: 'asc' | 'desc' }) {
  return (
    <Stack
      component="span"
      aria-hidden="true"
      sx={{
        ml: 0.75,
        fontSize: '0.625rem',
        color: 'grey.400',
        ...(direction === 'asc' && { '& .caret-up': { color: 'text.primary' } }),
        ...(direction === 'desc' && { '& .caret-down': { color: 'text.primary' } }),
      }}
    >
      <CaretUpOutlined className="caret-up" />
      <CaretDownOutlined className="caret-down" style={{ marginTop: -2 }} />
    </Stack>
  )
}
