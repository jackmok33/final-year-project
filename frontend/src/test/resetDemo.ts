/** Clears the fake IndexedDB demo dataset between legacy tests. */
import { assignExistingBatches } from '../domain/batches'
import { recordAudit, runExclusive } from '../services/legacy/demo/runtime'
import { createSeed } from '../services/legacy/seed'
import { writeDataset } from '../services/legacy/storage'

/** Isolated test-fixture setup, never exposed as an application command. */
export function resetDemo() {
  return runExclusive(async () => {
    const seed = await createSeed()
    assignExistingBatches(seed.dataset)
    recordAudit(seed.dataset, 'admin-a', 'Reset browser demo', 'demo-dataset')
    await writeDataset(seed.dataset, seed.files, [], true)
  })
}
