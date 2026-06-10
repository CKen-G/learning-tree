import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The fresh, gitignored content root the E2E server writes into (check-offs mutate files). */
export const E2E_RUN_DIR = path.resolve(here, '..', '.e2e-run');
const E2E_FIXTURE = path.resolve(here, '..', 'fixtures', 'e2e-content');

/**
 * Copy the pristine E2E fixture to a throwaway run dir so check-off writes never dirty the repo
 * fixture. Run from the Playwright `webServer.command` BEFORE the server boots — Playwright starts
 * `webServer` before `globalSetup`, so the content root must be prepared here, not in globalSetup.
 */
export function prepareContent(): void {
  rmSync(E2E_RUN_DIR, { recursive: true, force: true });
  cpSync(E2E_FIXTURE, E2E_RUN_DIR, { recursive: true });
}

// Only copy when run directly as a script (the webServer command). Importing this module for the
// E2E_RUN_DIR constant (e.g. from a spec) must NOT trigger a fixture re-copy mid-run.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  prepareContent();
}
