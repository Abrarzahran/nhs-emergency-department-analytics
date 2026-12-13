import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

async function onboard(page: Page, name = 'Test User') {
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`Good (morning|afternoon|evening|night), ${name.split(' ')[0]}`) })).toBeVisible();
}
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();

test.describe('Phase 1 critical flows', () => {
  test('onboarding, then data persists across reload', async ({ page }) => {
    await onboard(page);
    await page.goto('/finance/accounts');
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByLabel('Name').fill('Test current');
    await page.getByLabel('Balance on start date').fill('1500.50');
    await save(page);
    await expect(page.getByText('Test current').first()).toBeVisible();
    await page.reload();
    await expect(page.getByText('Test current').first()).toBeVisible();
    await expect(page.getByText('£1,500.50').first()).toBeVisible();
  });

  test('add a transaction and see it in net worth', async ({ page }) => {
    await onboard(page);
    await page.goto('/finance/accounts');
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByLabel('Name').fill('Main'); await page.getByLabel('Balance on start date').fill('1000');
    await save(page); await expect(page.getByText('Account added')).toBeVisible();
    await page.goto('/finance/transactions');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await page.getByLabel('Amount').fill('25.40'); await page.getByLabel('Description').fill('Lunch test');
    await save(page);
    await expect(page.getByText('Lunch test')).toBeVisible();
    await page.goto('/finance/accounts');
    await expect(page.getByText('£974.60').first()).toBeVisible();
  });

  test('add an EXTERMA job with a new customer', async ({ page }) => {
    await onboard(page);
    await page.goto('/work/exterma/jobs');
    await page.getByRole('button', { name: 'Job', exact: true }).click();
    await page.getByLabel('Treatment', { exact: true }).first().fill('Mice'); await page.getByRole('combobox', { name: 'Customer', exact: true }).selectOption('__new');
    await page.getByLabel('Price').fill('120');
    await page.getByLabel('Name').fill('Jane Customer');
    await save(page);
    await expect(page.getByText('£120.00').first()).toBeVisible();
  });

  test('add a job application', async ({ page }) => {
    await onboard(page);
    await page.goto('/work/career');
    await page.getByRole('button', { name: 'Application', exact: true }).click();
    await page.getByLabel('Company').fill('Acme Bio'); await page.getByRole('textbox', { name: 'Role', exact: true }).fill('Data Analyst');
    await save(page);
    await expect(page.getByText('Acme Bio').first()).toBeVisible();
  });

  test('create a goal and a task for today', async ({ page }) => {
    await onboard(page);
    await page.goto('/goals/tree');
    await page.getByRole('button', { name: 'Goal', exact: true }).click();
    await page.getByLabel('Title').fill('Ship Phase 1'); await save(page);
    await expect(page.getByText('Ship Phase 1').first()).toBeVisible();
  });

  test('backup export then restore replaces data', async ({ page }) => {
    await onboard(page);
    await page.goto('/finance/accounts');
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByLabel('Name').fill('Keep me'); await page.getByLabel('Balance on start date').fill('10'); await save(page); await expect(page.getByText('Account added')).toBeVisible();
    await page.goto('/more/settings');
    await page.getByRole('tab', { name: 'Data' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON backup' }).click()]);
    const file = await dl.path(); const text = fs.readFileSync(file!, 'utf8');
    expect(JSON.parse(text).format).toBe('project27-backup');
    // Change data after the backup
    await page.goto('/finance/accounts');
    await page.getByText('Keep me').first().click();
    await page.getByRole('button', { name: 'Archive' }).click(); await page.getByRole('button', { name: 'Archive' }).last().click();
    // Restore
    await page.goto('/more/settings'); await page.getByRole('tab', { name: 'Data' }).click();
    await page.getByLabel('Choose backup file').setInputFiles(file!);
    await expect(page.getByText('This replaces')).toBeVisible();
    await page.getByRole('button', { name: 'Replace my data' }).click();
    await page.waitForURL('**/');
    await page.goto('/finance/accounts');
    await expect(page.getByText('Keep me').first()).toBeVisible();
  });

  test('rejects an invalid backup file', async ({ page }) => {
    await onboard(page);
    await page.goto('/more/settings'); await page.getByRole('tab', { name: 'Data' }).click();
    await page.getByLabel('Choose backup file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(page.getByText('not a PROJECT 27 backup')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Replace my data' })).toBeDisabled();
  });

  test('works offline after first load', async ({ page, context }) => {
    await onboard(page);
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null || navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15000 });
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    await context.setOffline(true);
    await page.goto('/finance');
    await expect(page.getByRole('heading', { name: 'Finance' })).toBeVisible();
    await context.setOffline(false);
  });

  test('theme switch persists and quick add opens', async ({ page }) => {
    await onboard(page);
    await page.goto('/more/settings');
    await page.getByRole('tab', { name: 'Light' }).click();
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/light/);
    await page.keyboard.press('n');
    await expect(page.getByRole('dialog', { name: 'Quick add' }).or(page.getByText('Quick add'))).toBeVisible();
  });

  test('screen lock hides the app until the passcode is entered', async ({ page }) => {
    await onboard(page);
    await page.goto('/more/settings'); await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByLabel('New passcode').fill('1234'); await page.getByLabel('Repeat passcode').fill('1234');
    await page.getByRole('button', { name: 'Enable screen lock' }).click();
    await expect(page.getByText('Screen lock enabled')).toBeVisible();
    await page.reload();
    await expect(page.getByText('PROJECT 27 is locked')).toBeVisible();
    await page.getByLabel('Passcode').fill('0000'); await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByText('Wrong passcode.')).toBeVisible();
    await page.getByLabel('Passcode').fill('1234'); await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  });
});

test('first-run restore prefills onboarding from a backup file', async ({ page }) => {
  await page.goto('/');
  const backup = { format: 'project27-backup', schemaVersion: 1, exportedAt: 'x', tables: {}, settings: [{ key: 'profile', value: { name: 'Restored Person', birthDate: '2000-01-02', objectiveDate: '2030-01-02', onboarded: false, careerFocus: '' } }] };
  await page.getByLabel('Choose backup file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByLabel('Your name')).toHaveValue('Restored Person');
});
