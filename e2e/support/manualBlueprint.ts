import { expect, type Page } from '@playwright/test';

export async function addManualBlueprintRow(page: Page, type: string) {
  await page.getByRole('button', { name: 'Manual Mode', exact: true }).click();
  const rows = page.locator('.plan-editor-row');
  if (await rows.count() === 0) await page.getByRole('button', { name: 'Add Row', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await rows.first().locator('.plan-col-type select').selectOption(type);
  await rows.first().locator('.count-input').fill('1');
}
