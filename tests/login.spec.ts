import { randomBytes } from 'node:crypto';
import { submitVerificationCode } from '../support/automation-otp';
import { expectSecretValue } from '../support/expect-secret';
import { redactSensitive, rememberSensitive } from '../support/redact';
import { emailForExecution, markPasswordCollected } from '../support/signup-email';
import { EmailCodePage } from '../pages/email-code.page';
import { EmailSignInPage } from '../pages/email-sign-in.page';
import { EntryMethodPage } from '../pages/entry-method.page';
import { HomePage } from '../pages/home.page';
import { IdentityPage } from '../pages/identity.page';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/test';

/**
 * Workbook: Copy of Ustat365-Complete-Test Cases.xlsx
 * Application rule validateOnboardingVkn (live bundle):
 * digits only, exactly 10 digits, and 11 digits are rejected as a TCKN.
 * There is no checksum rule in that function.
 */
function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Add it to .env.`);
  return value;
}

function musavirPro() {
  return {
    apiUrl: requiredEnv('MUSAVIRPRO_API_URL'),
    username: requiredEnv('MUSAVIRPRO_USERNAME'),
    password: requiredEnv('MUSAVIRPRO_PASSWORD'),
  };
}

function gibCredentials() {
  return {
    username: requiredEnv('GIB_USERNAME'),
    password: requiredEnv('GIB_PASSWORD'),
  };
}

function taxpayerWs() {
  return {
    name: requiredEnv('TAXPAYER_WS_NAME'),
    username: requiredEnv('TAXPAYER_WS_USERNAME'),
    password: requiredEnv('TAXPAYER_WS_PASSWORD'),
  };
}

function apiHost(): string {
  return requiredEnv('AGENTDESK_API_HOST');
}

const sessionSecrets: string[] = [];

function redactSecrets(value: string): string {
  for (const secret of sessionSecrets) rememberSensitive(secret);
  return redactSensitive(value);
}

function rememberAccountPassword(email: string, password: string): void {
  rememberSensitive(password);
  sessionSecrets.push(password);
  markPasswordCollected(email);
}

async function connectMusavirPro(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: /Connect your accounting programs|Muhasebe programlarınızı bağlayın/ })).toBeVisible();
  const program = page.getByRole('button', { name: /MüşavirPro/ });
  await expect(program).toBeVisible({ timeout: 15_000 });
  await expect(program).toBeEnabled();
  if ((await program.getAttribute('aria-expanded')) !== 'true') await program.click({ timeout: 15_000 });

  const apiUrl = page.getByRole('textbox', { name: /MüşavirPro API URL/ });
  const username = page.getByRole('textbox', { name: 'Username', exact: true });
  const password = page.getByRole('textbox', { name: /^Password/ });
  await expect(apiUrl).toBeVisible({ timeout: 15_000 });
  await expect(username).toBeVisible();
  await expect(password).toBeVisible();
  console.info('[musavirpro] Fields confirmed: MüşavirPro API URL, Username, Password.');

  await apiUrl.fill(musavirPro().apiUrl);
  await expectSecretValue(apiUrl, musavirPro().apiUrl, 'MüşavirPro API URL was not entered.');
  await username.fill(musavirPro().username);
  await expectSecretValue(username, musavirPro().username, 'MüşavirPro username was not entered.');
  await password.fill(musavirPro().password);

  const verify = page.getByRole('button', { name: /Verify connection|Bağlantıyı doğrula/ });
  await expect(verify).toBeEnabled();
  const credentials = page.waitForResponse(
    (response) => response.url().includes('/api/integrations/musavirpro/credentials') && response.request().method() === 'POST',
  );
  await verify.click();
  const response = await credentials;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[musavirpro] Credential request returned HTTP ${status}.`);

  const success = page.getByText(/MüşavirPro is connected and verified|bağlandı ve doğrulandı/i);
  const failure = page.locator('main').getByText(/could not verify|valid MüşavirPro API URL|try again|Check the API URL/i);
  if (status >= 400) {
    let message = '';
    try {
      await failure.first().waitFor({ state: 'visible', timeout: 10_000 });
      message = redactSecrets(((await failure.first().textContent()) ?? '').replace(/\s+/g, ' ').trim());
    } catch {
      message = '';
    }
    throw new Error(`MüşavirPro verification failed. HTTP ${status}. UI: ${message || 'No form error was shown.'} Response: ${safeBody || '(empty)'}`);
  }
  await expect(success).toBeVisible({ timeout: 30_000 });
  console.info('[musavirpro] The connection is verified on the page.');
}

async function connectGib(page: Page): Promise<void> {
  await expect(page).toHaveURL(/[?&]onboarding=gib-connection(?:&|$)/);
  await expect(page.getByRole('heading', { name: /Interactive Tax Office credentials/ })).toBeVisible();
  const ready = page.getByText('Revenue Administration connection is ready. You can continue.');
  const start = page.getByRole('button', { name: 'Start connection', exact: true });
  await expect(ready.or(start)).toBeVisible({ timeout: 15_000 });
  if (await ready.isVisible()) {
    const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
    await expect(continueButton).toBeEnabled();
    await continueButton.click();
    await expect(page.getByRole('heading', { name: /Interactive Tax Office credentials/ })).toBeHidden({ timeout: 30_000 });
    console.info('[gib] The saved Revenue Administration connection was already ready.');
    return;
  }

  const productionButton = page.getByRole('button', { name: 'Production', exact: true });
  const productionRadio = page.getByRole('radio', { name: 'Production', exact: true });
  const production = (await productionRadio.count()) > 0 ? productionRadio : productionButton;
  await expect(production).toBeVisible();
  await production.click();
  await expect(page.getByText(/production Uyumsoft web-service endpoint/i)).toBeVisible();

  const username = page.getByRole('textbox', { name: 'Username', exact: true });
  const password = page.getByRole('textbox', { name: /^Password/ });
  await expect(username).toBeVisible();
  await expect(password).toBeVisible();
  console.info('[gib] Fields confirmed: WS environment, Username, Password.');
  await username.fill(gibCredentials().username);
  await expectSecretValue(username, gibCredentials().username, 'GİB username was not entered.');
  await password.fill(gibCredentials().password);

  await expect(start).toBeEnabled();
  const host = apiHost();
  const result = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes(host),
    { timeout: 30_000 },
  );
  await start.click();
  const response = await result;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[gib] Credential request returned HTTP ${status}.`);

  const failure = page.locator('main').getByText(/could not|invalid|incorrect|failed|try again|hatalı|geçersiz/i);
  if (status >= 400) {
    let message = '';
    try {
      await failure.first().waitFor({ state: 'visible', timeout: 10_000 });
      message = redactSecrets(((await failure.first().textContent()) ?? '').replace(/\s+/g, ' ').trim());
    } catch {
      message = '';
    }
    throw new Error(`GİB verification failed. HTTP ${status}. UI: ${message || 'No form error was shown.'} Response: ${safeBody || '(empty)'}`);
  }

  await expect(ready).toBeVisible({ timeout: 30_000 });
  console.info('[gib] Revenue Administration connection is ready.');
  const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();
  await expect(page.getByRole('heading', { name: /Interactive Tax Office credentials/ })).toBeHidden({ timeout: 30_000 });
  console.info(`[gib] HTTP ${status}. Continued from the Tax Authority screen.`);
}

async function includeNextlabTaxpayer(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'MüşavirPro taxpayers' });
  await expect(dialog).toBeVisible();
  const search = dialog.getByRole('searchbox', { name: 'Search by taxpayer name or tax ID' });
  await expect(search).toBeVisible();
  const taxpayerName = taxpayerWs().name;
  await search.fill(taxpayerName);
  await expect.poll(async () => dialog.getByText(taxpayerName, { exact: true }).isVisible(), {
    message: 'The configured taxpayer is not visible.',
    timeout: 15_000,
  }).toBe(true);
  const visibleNames = (await dialog.getByRole('listitem').allInnerTexts()).filter((text) => text.includes(taxpayerName));
  expect(visibleNames.length, 'The configured taxpayer must match one row.').toBe(1);
  const selectAll = dialog.getByRole('checkbox', { name: 'Select all' });
  await expect(selectAll).not.toBeChecked();
  const items = dialog.getByRole('listitem');
  let rowIndex = -1;
  for (let index = 0; index < await items.count(); index += 1) {
    if ((await items.nth(index).innerText()).includes(taxpayerName)) rowIndex = index;
  }
  expect(rowIndex, 'The configured taxpayer must match one row.').toBeGreaterThanOrEqual(0);
  const row = items.nth(rowIndex);
  const rowBox = row.getByRole('checkbox');
  await expect(rowBox).toHaveCount(1);
  await rowBox.check();
  await expect(rowBox).toBeChecked();
  const selectedOne = dialog.getByText('1 / 92');
  const selectedAll = dialog.getByText('92 / 92');
  const selected = await Promise.race([
    selectedOne.waitFor({ state: 'visible', timeout: 15_000 }).then(() => 'one' as const),
    selectedAll.waitFor({ state: 'visible', timeout: 15_000 }).then(() => 'all' as const),
  ]).catch(() => 'unknown' as const);
  if (selected === 'all') {
    await selectAll.uncheck();
    throw new Error('The filtered checkbox selected all 92 taxpayers. That selection was cleared.');
  }
  if (selected !== 'one') throw new Error('The selected count did not become 1 / 92.');
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  console.info('[taxpayer] Selected 1 / 92.');

  const username = dialog.getByRole('textbox', { name: /username|user name|kullanıcı/i });
  const password = dialog.getByRole('textbox', { name: /^Password|^Şifre|web servis/i });
  if ((await username.count()) === 0 || (await password.count()) === 0) {
    const buttons = (await dialog.getByRole('button').allInnerTexts()).map((label) => label.replace(/\s+/g, ' ').trim()).filter(Boolean);
    console.info(`[taxpayer] Web-service fields were not shown. Panel buttons: ${buttons.join(' | ') || '(none)'}`);
    throw new Error('The matching taxpayer is selected (1 / 92), but the panel did not show taxpayer web-service username and password fields.');
  }
  await username.first().fill(taxpayerWs().username);
  await expectSecretValue(username.first(), taxpayerWs().username, 'Taxpayer web-service username was not entered.');
  await password.first().fill(taxpayerWs().password);
  const save = dialog.getByRole('button', { name: /Save|Authorize|Verify|Kaydet|Yetkilendir|Bağlan/ });
  await expect(save.first()).toBeEnabled();
  const host = apiHost();
  const result = page.waitForResponse(
    (response) => ['POST', 'PUT', 'PATCH'].includes(response.request().method()) && response.url().includes(host),
    { timeout: 30_000 },
  );
  await save.first().click();
  const response = await result;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[taxpayer] Web-service request returned HTTP ${status}.`);
  if (status >= 400) {
    throw new Error(`Taxpayer web-service authorization failed. HTTP ${status}. Response: ${safeBody || '(empty)'}`);
  }
  const confirmed = dialog.getByText(/authorized|connected|verified|yetkilendirildi|bağlandı/i);
  await expect(confirmed.first()).toBeVisible({ timeout: 15_000 });
  console.info('[taxpayer] The panel confirmed the web-service authorization.');
}
const syntheticAddress = 'Test Neighbourhood, Test Street 1, Test District, Test City';

function createAccountPassword(): string {
  return `Ua${randomBytes(12).toString('base64url')}9`;
}

function recordMismatch(id: string, workbook: string, actual: string): void {
  const description = `${id}: workbook expected "${workbook}". Actual: ${actual}`;
  console.info(`[MISMATCH] ${description}`);
  test.info().annotations.push({ type: 'MISMATCH', description });
}

const headingOrder = [
  'Overview',
  'Your setup is complete',
  'Review your taxpayer list',
  'Connect your accounting programs',
  'Muhasebe programlarınızı bağlayın',
  'Select your accounting program',
  'Review your information',
  'Enter your practice details',
  'Add a phone number',
  'Add an email address',
  'Create a password',
  'Set your password',
  'What should we call you?',
];

async function confirmedHeading(page: Page): Promise<string> {
  const visible = page.locator('main').getByRole('heading', { level: 1 }).filter({ visible: true });
  await expect(visible.first()).toBeVisible({ timeout: 30_000 });
  const titles = (await visible.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const title = headingOrder.find((name) => titles.includes(name)) ?? titles[0] ?? '';
  if (/Interactive Tax Office/i.test(title)) return title;
  if (title === 'Muhasebe programlarınızı bağlayın') return 'Connect your accounting programs';
  return title;
}

async function signOut(page: Page): Promise<void> {
  const signOutControl = page
    .getByRole('menuitem', { name: /Sign out|Log out|Çıkış/i })
    .or(page.getByRole('button', { name: /Sign out|Log out|Çıkış/i }));
  if ((await signOutControl.count()) === 0) {
    const opener = page.getByRole('button', { name: /account|profile|user menu|menü/i });
    await expect(opener.first()).toBeVisible({ timeout: 15_000 });
    await opener.first().click({ timeout: 15_000 });
  }
  await expect(signOutControl.first()).toBeVisible({ timeout: 15_000 });
  await signOutControl.first().click({ timeout: 15_000 });
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/, { timeout: 30_000 });
}

async function signInWithCreatedAccount(page: Page, email: string, accountPassword: string | null): Promise<void> {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click({ timeout: 15_000 });
  const emailSignIn = new EmailSignInPage(page);
  await emailSignIn.expectReady();
  await emailSignIn.enterEmail(email);
  const password = page.getByRole('textbox', { name: /^(Password|Şifre)/ });
  if (accountPassword && (await password.count()) > 0) {
    await password.fill(accountPassword);
    await expect.poll(async () => (await password.inputValue()).length > 0).toBe(true);
    const submit = page.getByRole('button', { name: /Sign in|Log in|Giriş/i });
    await expect(submit.first()).toBeEnabled();
    await submit.first().click({ timeout: 15_000 });
    console.info('[TC-ON-010] Submitted sign-in with the password collected during sign-up. The password is not logged.');
  } else {
    console.info('[TC-ON-010] Sign-in has no account-password field. The same mailbox needs its verification code.');
    await emailSignIn.sendCodeAndRequireSuccess();
    await submitVerificationCode(page, email);
    await expect(page).not.toHaveURL(/[?&]onboarding=email-code(?:&|$)/, { timeout: 30_000 });
  }
  await new HomePage(page).expectSignedIn();
  console.info('[TC-ON-010] Login reached the signed-in application.');
}

function syntheticVkn(seed = Date.now()): string {
  const tail = String(seed).replace(/\D/g, '').slice(-9).padStart(9, '8');
  let value = `8${tail}`.slice(0, 10);
  if (value === '1234567890') value = '8000000001';
  const digits = value.replace(/\D/g, '');
  if (!/^\d+$/.test(value) || digits.length === 11 || digits.length !== 10) {
    throw new Error('Synthetic VKN does not meet the application rule.');
  }
  return value;
}

test.describe.configure({ mode: 'default' });

test.beforeEach(async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'These cases stay on headed Chromium.');
});

async function openWelcome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
}

async function selectEnglish(page: Page): Promise<void> {
  const english = page.getByRole('button', { name: 'English', exact: true });
  await expect(english).toBeVisible();
  await english.click({ timeout: 15_000 });
  await expect(english).toHaveAttribute('aria-pressed', 'true');
}

async function reachEntryMethod(page: Page): Promise<void> {
  await openWelcome(page);
  const dialog = page.getByRole('dialog');
  if ((await dialog.count()) > 0) {
    const close = dialog.getByRole('button', { name: /close|kapat|tamam/i });
    if ((await close.count()) > 0) await close.first().click({ timeout: 5_000 });
  }
  const start = page.getByRole('button', { name: 'Devam et', exact: true });
  await expect(start).toBeVisible();
  await start.click({ timeout: 15_000 });
  await expect(page).toHaveURL(/[?&]onboarding=entry-method(?:&|$)/);
  await selectEnglish(page);
}

test('TC-ON-001 welcome tour opens for a signed-out visit', async ({ page }) => {
  await openWelcome(page);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  const tourLabels = ['01', '02', '03', "Let's get started", 'Autoplay'];
  const missing: string[] = [];
  for (const label of tourLabels) {
    if ((await page.getByText(label, { exact: true }).count()) === 0) missing.push(label);
  }
  if (missing.length > 0) {
    recordMismatch('TC-ON-001', tourLabels.join(', '), `heading "${((await heading.textContent()) ?? '').replace(/\s+/g, ' ').trim()}"; missing ${missing.join(', ')}`);
    expect.soft(missing, 'Workbook welcome tour is not the current screen.').toEqual([]);
  }
  await expect(page.getByRole('button', { name: 'Devam et', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yardım', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Her mükellefe özel çalışır' })).toBeVisible();
  console.info('[TC-ON-001] Current welcome content is visible. The workbook tour remains a mismatch.');
});

test('TC-ON-002 welcome tour auto-advances', async ({ page }) => {
  await openWelcome(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const autoplay = page.getByRole('button', { name: /Pause value tour|Play value tour|Autoplay/i });
  if ((await autoplay.count()) === 0) {
    recordMismatch('TC-ON-002', 'Slide indicator advances 01 to 02 to 03', 'No autoplay control. Benefit articles stay on one screen.');
    expect.soft(autoplay, 'Autoplay control is not on the current welcome screen.').toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Kolayca düzenlenir' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tek tıkla aktarılır' })).toBeVisible();
  console.info('[TC-ON-002] Current benefit articles are visible. Autoplay remains a mismatch.');
});

test('TC-ON-003 pause, manual slide selection, and resume', async ({ page }) => {
  await openWelcome(page);
  await expect(page.getByRole('button', { name: 'Devam et', exact: true })).toBeVisible();
  const autoplay = page.getByRole('button', { name: /Pause value tour|Play value tour|Autoplay|Otomatik/i });
  if ((await autoplay.count()) === 0) {
    recordMismatch('TC-ON-003', 'Pause, select slide 03, then resume', 'No autoplay or slide tabs. Devam et remains available.');
    expect.soft(autoplay, 'Autoplay control is not on the current welcome screen.').toBeVisible();
  } else {
    await autoplay.click();
    await expect(autoplay).toHaveAccessibleName(/Play value tour|Paused/i);
  }
  await expect(page.getByRole('button', { name: 'Devam et', exact: true })).toBeEnabled();
  console.info('[TC-ON-003] The positive continue control is available. Autoplay remains a mismatch.');
});

test('TC-ON-004 start opens the entry method', async ({ page }) => {
  await openWelcome(page);
  const start = page.getByRole('button', { name: "Let's get started", exact: true });
  const devam = page.getByRole('button', { name: 'Devam et', exact: true });
  const englishOnWelcome = page.getByRole('button', { name: 'English', exact: true });
  await expect(devam.or(start)).toBeVisible();
  if ((await start.count()) === 0 || (await englishOnWelcome.count()) === 0) {
    recordMismatch('TC-ON-004', "Let's get started, with English already selected", 'Welcome uses Devam et. English is selected on the next screen.');
    expect.soft(start, '"Let\'s get started" is not the current welcome action.').toBeVisible();
  }
  await (await start.count() ? start : devam).click();
  await expect(page).toHaveURL(/[?&]onboarding=entry-method(?:&|$)/);
  await selectEnglish(page);
  await expect(page.getByRole('heading', { name: 'How would you like to continue?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with phone', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with email', exact: true })).toBeVisible();
  console.info('[TC-ON-004] Entry method is open.');
});

test('TC-ON-005 TR/EN switch and Turkish email validation', async ({ page }) => {
  const entry = new EntryMethodPage(page);
  const email = new EmailSignInPage(page);
  await reachEntryMethod(page);
  await entry.chooseEmail();
  await email.expectReady();
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await expect(page.getByRole('heading', { name: /E-posta adresiniz nedir\?/ })).toBeVisible();
  await page.getByRole('textbox', { name: /E-posta|Email/ }).fill('abc');
  await page.getByRole('button', { name: 'Kod gönder', exact: true }).click();
  await expect(page.getByText('Geçerli bir e-posta adresi girin.')).toBeVisible();
  console.info('[TC-ON-005] Turkish validation is visible.');
});

test('TC-ON-006 Continue with email opens the email step', async ({ page }) => {
  const entry = new EntryMethodPage(page);
  const email = new EmailSignInPage(page);
  await reachEntryMethod(page);
  await entry.chooseEmail();
  await expect(page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  await email.expectReady();
  await expect(email.sendCode).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Change sign-in method' }).or(page.getByRole('button', { name: 'Change sign-in method' }))).toBeVisible();
  console.info('[TC-ON-006] Email step is ready and Send code is disabled.');
});

test('TC-ON-007 Continue with phone opens the phone step', async ({ page }) => {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with phone', exact: true }).click();
  await expect(page).toHaveURL(/[?&]onboarding=phone(?:&|$)/);
  await expect(page.getByRole('heading', { name: 'What is your phone number?' })).toBeVisible();
  await expect(page.getByText('+90')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send code', exact: true })).toBeDisabled();
  console.info('[TC-ON-007] Phone step is open.');
});

test('TC-ON-008 Change sign-in method returns to the choice', async ({ page }) => {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  await page.getByRole('link', { name: 'Change sign-in method' }).or(page.getByRole('button', { name: 'Change sign-in method' })).click();
  await expect(page).toHaveURL(/[?&]onboarding=entry-method(?:&|$)/);
  console.info('[TC-ON-008] Returned to the entry method.');
});

test('TC-ON-036 later onboarding URLs are guarded when signed out', async ({ page }) => {
  await page.goto('/?onboarding=office');
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
  await page.goto('/?onboarding=email-code');
  await expect(page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  console.info('[TC-ON-036] Guard redirects match the case.');
});

test('TC-ON-037 Back and refresh keep the phone step', async ({ page }) => {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with phone', exact: true }).click();
  await page.getByRole('textbox', { name: /phone|telefon/i }).fill('5321112233');
  await page.getByRole('link', { name: 'Change sign-in method' }).or(page.getByRole('button', { name: 'Change sign-in method' })).click();
  await page.goBack();
  await expect(page).toHaveURL(/[?&]onboarding=phone(?:&|$)/);
  await page.reload();
  await expect(page).toHaveURL(/[?&]onboarding=phone(?:&|$)/);
  console.info('[TC-ON-037] Phone step survived Back and refresh.');
});

test('TC-ON-038 Help opens and closes setup help', async ({ page }) => {
  await openWelcome(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /Help|Yardım/ }).click();
  const englishHelp = page.getByRole('heading', { name: /Need help with setup\?/ });
  if ((await englishHelp.count()) === 0) {
    recordMismatch('TC-ON-038', 'Need help with setup? / You can reach our support team directly.', 'Turkish dialog: Yardıma mı ihtiyacınız var? / Destek ekibimize doğrudan ulaşabilirsiniz.');
    expect.soft(englishHelp, 'English help copy is not shown on the Turkish welcome screen.').toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Yardıma mı ihtiyacınız var?' })).toBeVisible();
  await expect(page.getByText('Destek ekibimize doğrudan ulaşabilirsiniz.')).toBeVisible();
  await page.getByRole('button', { name: 'Kurulum yardımını kapat', exact: true }).click();
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
  console.info('[TC-ON-038] Help opened and closed. English workbook copy remains a mismatch.');
});

test('TC-ON-039 mobile welcome and email layout at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(scrolls, 'The email step has horizontal scroll at 375 px.').toBe(false);
  const help = await page.getByRole('button', { name: /Help|Yardım/ }).boundingBox();
  const field = await page.getByRole('textbox').boundingBox();
  const overlaps = Boolean(
    help && field
    && help.x < field.x + field.width
    && help.x + help.width > field.x
    && help.y < field.y + field.height
    && help.y + help.height > field.y,
  );
  expect(overlaps, 'The Help tab overlaps the email field.').toBe(false);
  console.info('[TC-ON-039] Mobile email step has no horizontal scroll and no Help overlap.');
});

test('TC-AUTH-002 Send code stays disabled for empty and blank email', async ({ page }) => {
  const email = new EmailSignInPage(page);
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  await email.expectReady();
  await expect(email.sendCode).toBeDisabled();
  await email.emailAddress.fill('   ');
  await expect(email.sendCode).toBeDisabled();
  console.info('[TC-AUTH-002] Send code stayed disabled.');
});

test('TC-AUTH-003 invalid email is rejected without sending a code', async ({ page }) => {
  const email = new EmailSignInPage(page);
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  let otpSent = false;
  page.on('request', (request) => {
    if (request.method() === 'POST' && /email-otp|send-verification-otp/.test(request.url())) otpSent = true;
  });
  await email.emailAddress.fill('abc');
  await email.sendCode.click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(email.emailAddress).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  await email.emailAddress.fill('test@@x.com');
  await email.emailAddress.press('Enter');
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  expect(otpSent, 'An OTP request was sent for an invalid email.').toBe(false);
  console.info('[TC-AUTH-003] Invalid emails stayed on the email step.');
});

test('TC-AUTH-004 email edge formats stay on the email step', async ({ page }) => {
  const email = new EmailSignInPage(page);
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click();
  await email.expectReady();
  let otpSent = false;
  page.on('request', (request) => {
    if (request.method() === 'POST' && /email-otp|send-verification-otp/.test(request.url())) otpSent = true;
  });
  const rejected = ['a@b', 'test user@yopmail.com', `${'a'.repeat(320)}@yopmail.com`];
  for (const value of rejected) {
    await email.emailAddress.fill(value);
    await email.sendCode.click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  }
  await email.emailAddress.fill('TEST@YOPMAIL.COM');
  await expect(email.sendCode).toBeEnabled();
  expect(otpSent, 'An OTP request was sent while checking edge email formats.').toBe(false);
  console.info('[TC-AUTH-004] Rejected edge formats stayed on the email step. Upper case was not submitted.');
});

test('TC-AUTH-014 phone input keeps 10 digits and formats them', async ({ page }) => {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with phone', exact: true }).click();
  const field = page.getByRole('textbox');
  await field.pressSequentially('53a2b1112233445566');
  await expectSecretValue(field, '532 111 22 33', 'The sample phone number was not formatted.');
  console.info('[TC-AUTH-014] The sample phone number was formatted.');
});

test('TC-AUTH-015 short and landline numbers are rejected', async ({ page }) => {
  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with phone', exact: true }).click();
  const field = page.getByRole('textbox');
  const send = page.getByRole('button', { name: 'Send code', exact: true });
  await field.fill('532111223');
  await send.click();
  await expect(page.getByText('Enter a valid Turkish mobile number, for example +90 5XX XXX XX XX.')).toBeVisible();
  await expect(page).toHaveURL(/[?&]onboarding=phone(?:&|$)/);
  await field.fill('2121234567');
  await send.click();
  await expect(page.getByText('Enter a valid Turkish mobile number, for example +90 5XX XXX XX XX.')).toBeVisible();
  console.info('[TC-AUTH-015] Both numbers stayed on the phone step.');
});

test('TC-AUTH-020 signed-out protected URLs return to welcome', async ({ page }) => {
  await page.goto('/belgeler');
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
  await page.goto('/hafiza');
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
  console.info('[TC-AUTH-020] Protected routes redirected to welcome.');
});

test('TC-AUTH-028 Turkish sign-in copy and validation', async ({ page }) => {
  await openWelcome(page);
  await page.getByRole('button', { name: /Devam et|Hadi başlayalım|Let's get started/ }).click();
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await page.getByRole('button', { name: 'E-postayla devam et', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'E-posta adresiniz nedir?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kod gönder', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Giriş yöntemini değiştir' }).or(page.getByRole('button', { name: 'Giriş yöntemini değiştir' }))).toBeVisible();
  await page.getByRole('textbox', { name: /E-posta|Email/ }).fill('abc');
  await page.getByRole('button', { name: 'Kod gönder', exact: true }).click();
  await expect(page.getByText('Geçerli bir e-posta adresi girin.')).toBeVisible();
  console.info('[TC-AUTH-028] Turkish email copy matches the case.');
});

test('TC-AUTH-029 code step cannot be opened before a code is requested', async ({ page }) => {
  await page.goto('/?onboarding=email-code');
  await expect(page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  console.info('[TC-AUTH-029] email-code redirected to email.');
});

test('TC-ON-010 new mailbox continues through practice setup', async ({ page }) => {
  test.setTimeout(1_200_000);
  const newAccountEmail = emailForExecution(test.info().testId, test.info().retry);
  const sameAccountEmail = emailForExecution(test.info().testId, test.info().retry);
  if (sameAccountEmail !== newAccountEmail) {
    throw new Error('This execution generated a second mailbox.');
  }
  let accountPassword: string | null = null;
  const emailSignIn = new EmailSignInPage(page);
  const emailCode = new EmailCodePage(page);
  const identity = new IdentityPage(page);
  const fullName = 'Ayşe Yılmaz';
  const practiceName = 'Test Practice Window';
  const taxNumber = syntheticVkn();
  rememberSensitive(newAccountEmail);
  rememberSensitive(taxNumber);
  console.info('[TC-ON-010] A new mailbox and synthetic VKN were allocated.');

  await reachEntryMethod(page);
  await page.getByRole('button', { name: 'Continue with email', exact: true }).click({ timeout: 15_000 });
  await emailSignIn.enterEmail(newAccountEmail);
  await emailSignIn.sendCodeAndRequireSuccess();
  await emailCode.expectReady(newAccountEmail);
  await submitVerificationCode(page, newAccountEmail);
  await expect(page).not.toHaveURL(/[?&]onboarding=email-code(?:&|$)/, { timeout: 30_000 });
  let arrived = await confirmedHeading(page);
  console.info(`[TC-ON-010] After verification: ${arrived}.`);

  if (arrived === 'What should we call you?') {
    await identity.expectReady();
    await identity.enterFullName(fullName);
    await identity.continue();
    await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe('What should we call you?');
    arrived = await confirmedHeading(page);
    console.info('[TC-ON-010] Full name was accepted.');
  }

  if (arrived === 'Enter your practice details') {
  const sole = page.getByRole('radio', { name: 'Sole practice / self-employed', exact: true });
  await expect(sole).toBeVisible();
  await sole.check();
  await expect(sole).toBeChecked();

  const textboxes = page.getByRole('textbox');
  await expect(textboxes.first()).toBeVisible({ timeout: 15_000 });
  const labels = await textboxes.evaluateAll((elements) =>
    elements.map((element) => {
      const input = element as HTMLInputElement;
      return (input.labels?.[0]?.textContent || input.getAttribute('aria-label') || input.placeholder || '')
        .replace(/\s+/g, ' ')
        .trim();
    }),
  );
  console.info(`[TC-ON-010] Practice fields: ${labels.join(' | ')}`);
  const practiceFields: Array<[RegExp, string]> = [
    [/practice name|legal title/i, practiceName],
    [/tax|vkn/i, taxNumber],
    [/address/i, syntheticAddress],
  ];
  for (const [pattern, value] of practiceFields) {
    const field = page.getByRole('textbox', { name: pattern });
    await expect(field).toBeVisible();
    await field.fill(value);
    await expectSecretValue(field, value, 'A practice field does not match the value entered for this execution.');
  }
  const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();
  await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe('Enter your practice details');
  }

  const skipHeadings = ['Add a phone number', 'Add an email address'];
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const title = await confirmedHeading(page);
    console.info(`[TC-ON-010] Confirmed screen: ${title}`);

    if (/create a password|set your password|şifre oluştur/i.test(title)) {
      accountPassword = createAccountPassword();
      rememberAccountPassword(newAccountEmail, accountPassword);
      const password = page.getByRole('textbox', { name: /^(Password|Şifre)/ });
      const confirm = page.getByRole('textbox', { name: /Confirm|Tekrar/i });
      await expect(password).toBeVisible();
      await password.fill(accountPassword);
      if ((await confirm.count()) > 0) await confirm.fill(accountPassword);
      const save = page.getByRole('button', { name: /Continue|Save|Create/i });
      await expect(save.first()).toBeEnabled();
      await save.first().click({ timeout: 15_000 });
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      console.info('[TC-ON-010] The account password screen was saved. The password is not logged.');
      continue;
    }
    if (title === 'Your setup is complete' || title === 'Overview') {
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      console.info(`[TC-ON-010] Positive setup reached: ${title}`);
      if (title !== 'Overview') {
        const finish = page.getByRole('button', { name: /Continue|Go to overview|Finish/i });
        await expect(finish.first()).toBeEnabled();
        await finish.first().click({ timeout: 15_000 });
        await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).toBe('Overview');
      }
      await new HomePage(page).expectSignedIn();
      console.info('[TC-ON-010] Sign-up reached the signed-in application.');
      await signOut(page);
      console.info('[TC-ON-010] Signed out. Login uses the same mailbox.');
      await signInWithCreatedAccount(page, newAccountEmail, accountPassword);
      return;
    }
    if (title === 'Review your information') {
      const reviewItem = (label: string) => page.getByRole('listitem').filter({ hasText: label });
      await expect(reviewItem('Full name').getByText(fullName, { exact: true })).toBeVisible();
      await expect(reviewItem('Accounting practice').getByText(practiceName, { exact: true })).toBeVisible();
      await expect(reviewItem('Tax number (VKN)').getByText(taxNumber, { exact: true })).toBeVisible();
      const agreement = page.getByRole('checkbox', { name: 'Accept the Üstat365 Main Service and User Agreement' });
      await agreement.check();
      await expect(agreement).toBeChecked();
      const createPractice = page.getByRole('button', { name: 'Create my practice', exact: true });
      const practiceResponse = page.waitForResponse((response) =>
        response.url().includes('/api/onboarding/practice') && response.request().method() === 'POST',
      );
      await createPractice.click();
      const response = await practiceResponse;
      if (response.status() >= 400) {
        const message = ((await page.getByText(/already registered|could not|invalid|error/i).first().textContent().catch(() => null)) ?? '').trim();
        throw new Error(message || `Create my practice returned ${response.status()}.`);
      }
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }
    if (title === 'Connect your accounting programs') {
      const officeForm = page.getByRole('textbox', { name: /MüşavirPro API URL/ })
        .waitFor({ state: 'visible', timeout: 15_000 })
        .then(() => 'office' as const)
        .catch(() => 'absent' as const);
      const taxOffice = page.waitForURL(/[?&]onboarding=gib-connection(?:&|$)/, { timeout: 15_000 })
        .then(() => 'gib' as const)
        .catch(() => 'absent' as const);
      const portfolio = page.waitForURL(/[?&]onboarding=portfolio-preparing(?:&|$)/, { timeout: 15_000 })
        .then(() => 'portfolio' as const)
        .catch(() => 'absent' as const);
      const nextScreen = await Promise.race([officeForm, taxOffice, portfolio]);
      if (nextScreen === 'portfolio' || /portfolio-preparing/.test(page.url())) {
        console.info('[TC-ON-010] Setup continued to taxpayer review.');
        continue;
      }
      if (nextScreen === 'gib' || /[?&]onboarding=gib-connection(?:&|$)/.test(page.url())) {
        console.info('[TC-ON-010] Program step moved to the Tax Authority screen before the office form was shown.');
        await connectGib(page);
        await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
        continue;
      }
      if (nextScreen !== 'office') {
        throw new Error('The accounting-program screen did not show the MüşavirPro form.');
      }
      await connectMusavirPro(page);
      const next = page.getByRole('button', { name: 'Continue', exact: true })
        .or(page.getByRole('button', { name: 'Continue to GİB connection', exact: true }))
        .or(page.getByRole('button', { name: 'Continue setup', exact: true }));
      await expect(next.first()).toBeEnabled({ timeout: 20_000 });
      await next.first().click();
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }
    if (title === 'Select your accounting program') {
      const openGib = page.getByRole('button', { name: /GİB|GIB|Tax Authority/ });
      await expect(openGib.first()).toBeVisible();
      await expect(openGib.first()).toBeEnabled();
      await openGib.first().click();
      await page.waitForURL(/[?&]onboarding=gib-connection(?:&|$)/, { timeout: 30_000 });
      continue;
    }
    if (/Interactive Tax Office/i.test(title) || /[?&]onboarding=gib-connection(?:&|$)/.test(page.url())) {
      await connectGib(page);
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }
    if (title === 'Review your taxpayer list') {
      await expect(page.getByText('MüşavirPro is connected')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Connect GİB', level: 3 })).toBeVisible();
      await expect(page.getByText('Connection complete').first()).toBeVisible();
      const review = page.getByRole('button', { name: 'Review taxpayers', exact: true });
      await expect(review).toBeVisible();
      await expect(review).toBeEnabled();
      await review.click();
      await includeNextlabTaxpayer(page);
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }
    if (skipHeadings.includes(title)) {
      const skip = page.getByRole('button', { name: /Skip for now|Continue later|Continue setup/ });
      await expect(skip.first()).toBeEnabled();
      await skip.first().click();
      const confirm = page.getByRole('button', { name: 'Continue setup', exact: true });
      if ((await confirm.count()) > 0) {
        await expect(confirm).toBeEnabled();
        await confirm.click();
      }
      await expect.poll(() => confirmedHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }
    throw new Error(`Unexpected screen during the positive setup flow: ${title}.`);
  }
  throw new Error('Setup did not finish.');
});

test('synthetic VKN meets the live 10-digit rule and is not reused', async () => {
  const first = syntheticVkn(1_761_234_567_890);
  const second = syntheticVkn(1_761_234_567_891);
  expect(/^\d{10}$/.test(first), 'Synthetic VKN must be 10 digits.').toBe(true);
  expect(/^\d{10}$/.test(second), 'Synthetic VKN must be 10 digits.').toBe(true);
  expect(first === '1234567890', 'Synthetic VKN used a blocked value.').toBe(false);
  expect(first === second, 'Synthetic VKNs must differ.').toBe(false);
  console.info('[vkn] Two different synthetic values pass the 10-digit rule.');
});
