/** Display copy and accessibility labels for ServiceHealthPage. */
import { workspaceLabels } from '../../domain/workspace.content'

export const serviceHealthPageContent = {
  administration: workspaceLabels.administration,
  title: 'Service health',
  subtitle: 'Check that applicants can be saved and assessed.',
  refresh: 'Refresh status',
  checking: 'Checking…',
  services: 'Services',
  server: 'Server and database',
  model: 'AI model',
  worker: 'Assessment worker',
  queue: 'Assessment queue',
  available: 'Available',
  models: {
    available: 'Available',
    unavailable: 'Unavailable',
    'not configured': 'Not configured',
  },
  workers: {
    working: 'Working',
    idle: 'Idle',
    'waiting for model': 'Waiting for the AI model',
    'not responding': 'Not responding',
  },
  queueSize: (waiting: number, running: number) => `${waiting} waiting, ${running} running`,
  modelUnavailable:
    'The AI model cannot be reached. Queued applicants will wait and start when it is back.',
  modelNotConfigured: 'No AI model is connected, so applicants cannot be assessed.',
  workerNotResponding: (since: string) =>
    `An assessment has been waiting since ${formatTime(since)}. Start the assessment worker.`,
  checkedAt: (timestamp: number) => `Last checked: ${formatTime(timestamp)}`,
} as const

function formatTime(value: string | number) {
  return new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' })
}
