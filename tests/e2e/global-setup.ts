import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The fresh, gitignored content root the E2E server writes into (check-offs mutate files). */
export const E2E_RUN_DIR = path.resolve(here, '..', '.e2e-run');
const E2E_FIXTURE = path.resolve(here, '..', 'fixtures', 'e2e-content');

/**
 * Playwright global setup: copy the pristine E2E fixture to a throwaway run dir so check-off
 * writes never dirty the repo fixture. Recreated every run.
 */
export default function globalSetup(): void {
  rmSync(E2E_RUN_DIR, { recursive: true, force: true });
  cpSync(E2E_FIXTURE, E2E_RUN_DIR, { recursive: true });
}
