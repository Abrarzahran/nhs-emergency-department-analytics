/** UI flow for bank connections. The backend is mocked in the browser with hand-written, synthetic responses. This is not a live bank test. */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const PW = 'synthetic test passphrase 2031'; const ACC = 'aaaaaaaa-0000-4000-8000-000000000001'; const CAT = 'cccccccc-0000-4000-8000-000000000001'; const SPACE = 'ssssssss-0000-4000-8000-000000000001';
const nav = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
async function setup(page: Page) {
  await page.goto('/');
  await page.getByLabel('New password').fill(PW); await page.getByLabel('Repeat password').fill(PW);
  await page.getByRole('button', { name: 'Create vault' }).click(); await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Synthetic Person'); await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
}
const feedItem = (id: string, amount: number, dir: 'IN' | 'OUT', iso: string, extra: object = {}) => ({ feedItemUid: id, amount: { currency: 'GBP', minorUnits: amount }, direction: dir, transactionTime: iso, status: 'SETTLED', source: 'MASTER_CARD', counterPartyName: 'Synthetic Shop', spendingCategory: 'GROCERIES', ...extra });
function mockBackend(page: Page, state: { mode: 'ok' | 'reject'; balance: number; items: object[]; calls: string[]; sawKey: string[] }) {
  return page.route('**/api/banking/starling*', async (route) => {
    const url = new URL(route.request().url()); const action = url.searchParams.get('action'); state.calls.push(action ?? ''); state.sawKey.push(route.request().headers()['authorization'] ?? '');
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (state.mode === 'reject') return json(502, { error: { code: 'TOKEN_REJECTED', message: 'Starling refused the access token. Check that it is valid and has the read scopes.' } });
    if (action === 'accounts') return json(200, { fetchedAt: new Date().toISOString(), skipped: [], accounts: [{ externalId: ACC, name: 'Personal', kind: 'current', currency: 'GBP', feedCategoryId: CAT, effectiveBalance: state.balance, clearedBalance: state.balance }, { externalId: SPACE, name: 'Rainy day (Space)', kind: 'savings', currency: 'GBP', feedCategoryId: null, effectiveBalance: 250000, clearedBalance: 250000, parentExternalId: ACC }] });
    const items = state.items.map((i: any) => ({ externalId: i.feedItemUid, accountExternalId: ACC, date: i.transactionTime.slice(0, 10), time: i.transactionTime, amount: i.direction === 'IN' ? i.amount.minorUnits : -i.amount.minorUnits, description: i.counterPartyName, merchant: i.counterPartyName, status: 'settled', isInternalTransfer: false, bankCategory: i.spendingCategory }));
    return json(200, { fetchedAt: new Date().toISOString(), transactions: items });
  });
}
const recent = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

test('connect, sync, refresh idempotently, change ownership, reject, reconnect, disconnect', async ({ page }) => {
  const state = { mode: 'ok' as 'ok' | 'reject', balance: 99000, items: [feedItem('i1', 1234, 'OUT', recent(3)), feedItem('i2', 50000, 'IN', recent(2), { counterPartyName: 'Synthetic Employer', spendingCategory: 'INCOME' })], calls: [] as string[], sawKey: [] as string[] };
  await mockBackend(page, state); await setup(page); await nav(page, '/finance/connected');
  await expect(page.getByText('No bank connected')).toBeVisible(); await expect(page.getByText('Santander').first()).toBeVisible();
  await page.getByLabel('Sync API key').fill('synthetic-sync-key'); await page.getByRole('button', { name: 'Save key' }).click(); await expect(page.getByText('Key saved')).toBeVisible();
  await page.getByRole('button', { name: 'Connect', exact: true }).first().click();
  await page.getByRole('button', { name: 'Check connection' }).click();
  await expect(page.getByText('Found 1 account')).toBeVisible();
  await page.getByRole('button', { name: 'Connect and sync' }).click();
  await expect(page.getByText(/Synced: 2 new/)).toBeVisible();
  expect(state.sawKey.every((k) => k === 'Bearer synthetic-sync-key')).toBe(true);
  await expect(page.getByText('Connected', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('£990.00').first()).toBeVisible(); await expect(page.getByText('Rainy day (Space)')).toBeVisible(); await expect(page.getByText('£2,500.00').first()).toBeVisible();
  // idempotent refresh
  await page.getByRole('button', { name: 'Refresh' }).click(); await expect(page.getByText(/Synced: 0 new/)).toBeVisible();
  // the income arrives unclassified, so it is in the review inbox rather than counted silently
  await expect(page.getByRole('link', { name: /Review \(\d+\)/ })).toBeVisible();
  // ownership
  await page.getByLabel('Ownership of Personal').selectOption('business'); await expect(page.getByText('Ownership updated')).toBeVisible();
  await expect(page.getByLabel('Ownership of Personal')).toHaveValue('business');
  // bank balance disagrees: drift is shown, not hidden
  state.balance = 95000; await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/less in your records than the bank reports|more in your records than the bank reports/)).toBeVisible();
  await page.getByRole('button', { name: 'Use bank balance' }).click(); await page.getByRole('button', { name: 'Accept bank balance' }).click(); await expect(page.getByText('Balance matched to the bank')).toBeVisible();
  // token rejected
  state.mode = 'reject'; await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Reconnect needed')).toBeVisible(); await expect(page.getByText(/refused the access token/).first()).toBeVisible();
  state.mode = 'ok'; await page.getByRole('button', { name: 'Reconnect' }).click(); await expect(page.getByText('Connected', { exact: true }).first()).toBeVisible();
  // disconnect stops syncing and keeps data
  await page.getByRole('button', { name: 'Disconnect' }).click(); await page.getByRole('button', { name: 'Disconnect', exact: true }).last().click();
  await expect(page.getByText('Disconnected', { exact: true }).first()).toBeVisible(); await expect(page.getByRole('button', { name: 'Refresh' })).toBeDisabled();
  await expect(page.getByText('Personal').first()).toBeVisible();
});

test('without a deployed backend the page says so and nothing pretends to be connected', async ({ page }) => {
  await setup(page); await nav(page, '/finance/connected');
  await page.getByLabel('Sync API key').fill('synthetic-sync-key'); await page.getByRole('button', { name: 'Save key' }).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).first().click(); await page.getByRole('button', { name: 'Check connection' }).click();
  await expect(page.getByRole('alert')).toContainText(/not deployed|BACKEND_UNREACHABLE/);
  await expect(page.getByRole('button', { name: 'Connect and sync' })).toHaveCount(0);
});

test('the review inbox confirms a category and offers a learned rule', async ({ page }) => {
  const state = { mode: 'ok' as const, balance: 99000, items: [feedItem('i1', 800, 'OUT', recent(2), { counterPartyName: 'Synthetic Cafe', spendingCategory: 'GENERAL' })], calls: [] as string[], sawKey: [] as string[] };
  await mockBackend(page, state); await setup(page); await nav(page, '/finance/connected');
  await page.getByLabel('Sync API key').fill('k-synthetic'); await page.getByRole('button', { name: 'Save key' }).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).first().click(); await page.getByRole('button', { name: 'Check connection' }).click(); await page.getByRole('button', { name: 'Connect and sync' }).click();
  await expect(page.getByText(/Synced: 1 new/)).toBeVisible();
  await nav(page, '/finance/review');
  await expect(page.getByText('Needs a category')).toBeVisible();
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Eating out' }); await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('button', { name: /Always file/ })).toBeVisible(); await page.getByRole('button', { name: /Always file/ }).click();
  await expect(page.getByText('Nothing to review')).toBeVisible();
});
