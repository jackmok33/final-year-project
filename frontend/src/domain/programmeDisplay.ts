/** Formats compact programme names, intake years and labels such as 'CSML 26/27'. */
import type { Programme } from './types'
import { normalizeIntakeYear } from './intakes'

const abbreviations: Record<string, string> = {
  'Computational Statistics and Machine Learning MSc': 'CSML',
  'Computer Science MSc': 'CS',
  'Machine Learning MSc': 'ML',
}

/** Short programme name used in navigation, such as 'CSML'. */
export function programmeName(programme: Programme): string {
  return abbreviations[programme.name] ?? programme.name
}

/** Compact intake year such as '26/27'; descriptive saved years stay unchanged. */
export function compactIntakeYear(year: string): string {
  const normalized = normalizeIntakeYear(year)
  return normalized ? `${normalized.slice(2, 4)}/${normalized.slice(-2)}` : year
}

export function programmeIntakeLabel(programme: Programme, year: string): string {
  return `${programmeName(programme)} ${compactIntakeYear(year)}`
}
