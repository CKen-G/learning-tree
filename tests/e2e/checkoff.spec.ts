import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { E2E_RUN_DIR } from './prepare-content';

const LINEAR_FILE = path.join(E2E_RUN_DIR, 'algebra', 'equations', '01-linear.md');

async function openLinear(page: import('@playwright/test').Page) {
  await page.getByRole('treeitem', { name: 'Algebra' }).press('ArrowRight');
  await page.getByRole('treeitem', { name: 'Equations' }).press('ArrowRight');
  await page.getByRole('treeitem', { name: 'Linear Equations' }).click();
}

test('check-off is interruption-free and persists (§19.4)', async ({ page }) => {
  await page.goto('/');

  let navigated = false;
  page.on('framenavigated', () => {
    navigated = true;
  }); // criterion 1 guard

  await openLinear(page);

  const before = await page.evaluate(() => ({
    y: window.scrollY,
    pane: document.querySelector('#reader')!.scrollTop,
    rect: document.querySelector('[data-testid=stable-ref]')!.getBoundingClientRect().top,
  }));

  await page.getByRole('checkbox', { name: 'Linear Equations' }).check();

  await expect(page.getByRole('checkbox', { name: 'Linear Equations' })).toBeChecked();
  await expect(page.getByRole('dialog')).toHaveCount(0); // criterion 2
  await expect(page.getByRole('treeitem', { name: 'Equations', expanded: true })).toHaveCount(1); // criterion 5

  const after = await page.evaluate(() => ({
    y: window.scrollY,
    pane: document.querySelector('#reader')!.scrollTop,
    rect: document.querySelector('[data-testid=stable-ref]')!.getBoundingClientRect().top,
  }));
  expect(after).toEqual(before); // criteria 3 + 4
  expect(navigated).toBe(false); // criterion 1

  // Branch progress badge reflects the new state (1 of 2 in Equations). Scope to the expanded
  // branch row: a bare `name: 'Equations'` also matches the "Linear/Quadratic Equations" leaves.
  await expect(page.getByRole('treeitem', { name: 'Equations', expanded: true })).toContainText(
    '50%',
  );

  // Persistence via frontmatter: reload and the box is still checked; file written on disk.
  await page.reload();
  await page.getByRole('treeitem', { name: 'Algebra' }).press('ArrowRight');
  await page.getByRole('treeitem', { name: 'Equations' }).press('ArrowRight');
  await expect(page.getByRole('checkbox', { name: 'Linear Equations' })).toBeChecked();
  expect(readFileSync(LINEAR_FILE, 'utf8')).toContain('completed: true');
});

test('keyboard toggle works and focus is not stolen by a background SSE refresh (criterion 7)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('treeitem', { name: 'Algebra' }).press('ArrowRight');
  await page.getByRole('treeitem', { name: 'Equations' }).press('ArrowRight');

  // Use a leaf the persistence test does not touch (Quadratic), so the two tests stay
  // independent of each other's on-disk writes within a single run.
  const quadratic = page.getByRole('treeitem', { name: 'Quadratic Equations' });
  await quadratic.focus();
  await quadratic.press(' '); // keyboard toggle
  await expect(page.getByRole('checkbox', { name: 'Quadratic Equations' })).toBeChecked();

  const focusedBefore = await page.evaluate(() => document.activeElement?.getAttribute('data-path'));
  expect(focusedBefore).toBe('algebra/equations/02-quadratic.md');

  // Inject a background EXTERNAL edit → server broadcasts tree-changed → client refetches tree.
  writeFileSync(
    path.join(E2E_RUN_DIR, 'algebra', 'equations', '03-external.md'),
    '---\ntitle: Z External\n---\n# external\n',
    'utf8',
  );

  // Wait for the refresh to land (the new node appears in the tree).
  await expect(page.getByRole('treeitem', { name: 'Z External' })).toBeVisible({ timeout: 5000 });

  // Focus must still be on the same row — the SSE re-render did not steal it.
  const focusedAfter = await page.evaluate(() => document.activeElement?.getAttribute('data-path'));
  expect(focusedAfter).toBe('algebra/equations/02-quadratic.md');
});
