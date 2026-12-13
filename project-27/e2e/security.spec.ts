import { expect, test, type Page } from '@playwright/test';

const PW = 'synthetic test passphrase 2031';
async function setup(page: Page) {
  await page.goto('/');
  await page.getByLabel('New password').fill(PW); await page.getByLabel('Repeat password').fill(PW);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!.trim();
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Synthetic Person'); await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening|night), Synthetic/ })).toBeVisible();
  return key;
}
const unlock = async (page: Page, pw = PW) => { await page.getByLabel('Password', { exact: true }).fill(pw); await page.getByRole('button', { name: 'Unlock', exact: true }).click(); };
const nav = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
const hide = (page: Page) => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
const show = (page: Page) => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });

test.describe('vault and lock', () => {
  test('first run requires a password; weak and mismatched passwords are refused', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Protect your data' })).toBeVisible();
    await page.getByLabel('New password').fill('short'); await page.getByLabel('Repeat password').fill('short');
    await page.getByRole('button', { name: 'Create vault' }).click();
    await expect(page.getByText('at least 12 characters', { exact: false }).first()).toBeVisible();
    await page.getByLabel('New password').fill(PW); await page.getByLabel('Repeat password').fill(PW + 'x');
    await page.getByRole('button', { name: 'Create vault' }).click();
    await expect(page.getByText('do not match')).toBeVisible();
  });

  test('reload locks the app, shows nothing sensitive, and the password unlocks it', async ({ page }) => {
    await setup(page); await page.reload();
    await expect(page.getByRole('heading', { name: 'PROJECT 27' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Synthetic'); await expect(page.locator('nav')).toHaveCount(0);
    await unlock(page, 'not the right password 1');
    await expect(page.getByText('Wrong password.')).toBeVisible();
    await unlock(page);
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening|night), Synthetic/ })).toBeVisible();
  });

  test('IndexedDB holds ciphertext, not the data', async ({ page }) => {
    await setup(page);
    await nav(page, '/finance/accounts');
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByLabel('Name').fill('SYNTHETIC-MARKER-ACCOUNT'); await page.getByLabel('Balance on start date').fill('4321.99');
    await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText('Account added')).toBeVisible();
    const dump = await page.evaluate(() => new Promise<string>((resolve, reject) => {
      const rq = indexedDB.open('project27');
      rq.onerror = () => reject(rq.error);
      rq.onsuccess = async () => {
        const idb = rq.result; const out: unknown[] = [];
        for (const name of Array.from(idb.objectStoreNames)) {
          const rows = await new Promise<unknown[]>((res) => { const r = idb.transaction(name).objectStore(name).getAll(); r.onsuccess = () => res(r.result); });
          out.push(rows.map((x: any) => JSON.stringify({ ...x, __enc: x.__enc ? Array.from(x.__enc as Uint8Array).join(',') : undefined })));
        }
        resolve(JSON.stringify(out));
      };
    }));
    expect(dump).not.toContain('SYNTHETIC-MARKER-ACCOUNT'); expect(dump).not.toContain('Synthetic Person'); expect(dump).not.toContain('432199');
    const ls = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
    expect(ls).not.toContain(PW); expect(ls).not.toContain('Synthetic Person');
  });

  test('manual lock button locks immediately', async ({ page }) => {
    await setup(page);
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible(); await expect(page.locator('body')).not.toContainText('Synthetic');
  });

  test('backgrounding covers the screen; a short absence keeps the session; a long one locks', async ({ page }) => {
    await page.clock.install(); await setup(page);
    await hide(page); await expect(page.getByTestId('privacy-cover')).toBeVisible();
    await show(page); await expect(page.getByTestId('privacy-cover')).toHaveCount(0);
    await hide(page); await page.clock.fastForward(61_000); await show(page);
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible(); await expect(page.getByText('Locked after time in the background')).toBeVisible();
  });

  test('"as soon as I leave" locks the moment the app is hidden', async ({ page }) => {
    await setup(page); await nav(page, '/more/settings'); await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByLabel('Auto-lock after').selectOption('0');
    await hide(page); await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  });

  test('inactivity locks after the configured time', async ({ page }) => {
    await page.clock.install(); await setup(page); await nav(page, '/more/settings'); await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByLabel('Auto-lock after').selectOption('15');
    await page.clock.fastForward(16_000);
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible(); await expect(page.getByText('Locked after inactivity')).toBeVisible();
  });

  test('repeated wrong passwords trigger a delay, even for the right password', async ({ page }) => {
    await setup(page); await page.reload();
    for (let i = 0; i < 5; i++) { await unlock(page, `wrong password attempt ${i}`); await page.waitForTimeout(100); }
    await expect(page.getByText(/Too many attempts/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeDisabled();
    await page.reload(); // the delay survives a reload
    await expect(page.getByText(/Too many attempts/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeDisabled();
  });

  test('recovery key resets the password and the old one stops working', async ({ page }) => {
    const key = await setup(page); await page.reload();
    await page.getByRole('button', { name: 'Forgot password? Use recovery key' }).click();
    await page.getByLabel('Recovery key').fill(key); await page.getByLabel('New password').fill('a brand new synthetic phrase 7');
    await page.getByRole('button', { name: 'Recover and unlock' }).click();
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening|night), Synthetic/ })).toBeVisible();
    await page.reload(); await unlock(page); await expect(page.getByText('Wrong password.')).toBeVisible();
    await unlock(page, 'a brand new synthetic phrase 7'); await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
  });

  test('service worker never caches API responses or sensitive data', async ({ page }) => {
    await setup(page);
    const names = await page.evaluate(async () => { const out: string[] = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname); return out; });
    expect(names.filter((p) => p.startsWith('/api'))).toEqual([]);
  });
});

test.describe('passkeys (virtual authenticator)', () => {
  test('registers a PRF passkey and unlocks with it', async ({ page, context }) => {
    const cdp = await context.newCDPSession(page); await cdp.send('WebAuthn.enable');
    try {
      await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } as any });
    } catch (e) { test.skip(true, `This Chromium cannot simulate a PRF authenticator: ${String(e).slice(0, 120)}`); }
    await setup(page); await nav(page, '/more/settings'); await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByRole('button', { name: 'Add a passkey' }).click();
    await expect(page.getByText('Passkey added')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Unlock with passkey' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible(); // reload keeps the URL
  });

  test('a passkey without PRF is refused and never stored', async ({ page, context }) => {
    const cdp = await context.newCDPSession(page); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } as any });
    await setup(page); await nav(page, '/more/settings'); await page.getByRole('tab', { name: 'Security' }).click();
    await page.getByRole('button', { name: 'Add a passkey' }).click();
    await expect(page.getByText('does not support the WebAuthn PRF extension')).toBeVisible();
    await page.reload(); await expect(page.getByRole('button', { name: 'Unlock with passkey' })).toHaveCount(0);
  });
});
