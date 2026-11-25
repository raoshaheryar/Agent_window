import { join } from 'node:path';
import dotenv from 'dotenv';
import { EmailCodePage } from '../pages/email-code.page';
import { EmailSignInPage } from '../pages/email-sign-in.page';
import { EntryMethodPage } from '../pages/entry-method.page';
import { HomePage } from '../pages/home.page';
import { IdentityPage } from '../pages/identity.page';
import { PracticeDetailsPage } from '../pages/practice-details.page';
import { WelcomePage } from '../pages/welcome.page';
import { submitVerificationCode } from '../support/automation-otp';
import { expectSecretValue } from '../support/expect-secret';
import { redactSensitive, rememberSensitive } from '../support/redact';
import { emailForExecution, markPasswordCollected } from '../support/signup-email';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/test';

dotenv.config({ path: join(process.cwd(), '.env') });

const fullName = 'Ayşe Yılmaz';
const practiceName = 'Test Practice Window';
const syntheticAddress = 'Test Neighbourhood, Test Street 1, Test District, Test City';

const headingOrder = [
  'Overview',
  'Your setup is complete',
  'Connect your accounting programs',
  'Select your accounting program',
  'Transferring your taxpayers to Üstat365',
  'Review your taxpayer list',
  'Review your information',
  'Enter your practice details',
  'Add a phone number',
  'Add an email address',
  'Create a password',
  'Set your password',
  'What should we call you?',
];

function syntheticVkn(seed = Date.now()): string {
  const tail = String(seed).replace(/\D/g, '').slice(-9).padStart(9, '8');
  let value = `8${tail}`.slice(0, 10);
  if (value === '1234567890') value = '8000000001';
  if (!/^\d{10}$/.test(value)) throw new Error('Synthetic VKN does not meet the 10-digit rule.');
  return value;
}

async function visibleHeading(page: Page): Promise<string> {
  const visible = page.getByRole('heading', { level: 1 }).filter({ visible: true });
  await expect(visible.first()).toBeVisible({ timeout: 30_000 });
  const titles = (await visible.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const raw = headingOrder.find((name) => titles.includes(name)) ?? titles[0] ?? '';
  if (raw === 'Muhasebe programlarınızı bağlayın') return 'Connect your accounting programs';
  return raw;
}

async function waitForManualCode(page: Page, email: string, purpose: string): Promise<void> {
  const emailCode = new EmailCodePage(page);
  await submitVerificationCode(page, email);
  const limited = page.getByRole('alert').filter({ hasText: /too many requests/i });
  if (await limited.isVisible()) {
    const waitButton = page.getByRole('button', { name: /Wait \d+ seconds/i });
    const label = ((await waitButton.textContent()) ?? '').replace(/\s+/g, ' ').trim();
    const seconds = Number(label.match(/(\d+)/)?.[1] ?? '90');
    console.info(`[signup] ${purpose} verification is rate limited. Waiting ${seconds} seconds before one retry.`);
    await expect(page.getByRole('button', { name: 'Send a new code', exact: true })).toBeEnabled({ timeout: (seconds + 20) * 1000 });
    await emailCode.verifyAndContinue.click({ timeout: 15_000 });
  }
  await expect(page).not.toHaveURL(/[?&]onboarding=email-code(?:&|$)/, { timeout: 30_000 });
  console.info(`[signup] ${purpose} verification left the code screen.`);
}

async function openEmailStep(page: Page): Promise<EmailSignInPage> {
  const welcome = new WelcomePage(page);
  if (!/[?&]onboarding=welcome(?:&|$)/.test(page.url())) await welcome.open();
  await welcome.continue();
  const entry = new EntryMethodPage(page);
  await entry.selectEnglish();
  await entry.chooseEmail();
  const emailSignIn = new EmailSignInPage(page);
  await emailSignIn.expectReady();
  return emailSignIn;
}

async function fillPractice(page: Page, taxNumber: string): Promise<void> {
  const practice = new PracticeDetailsPage(page);
  await practice.expectTypeChoice();
  await practice.selectSolePractice();
  const fields: Array<[RegExp, string]> = [
    [/practice name|legal title/i, practiceName],
    [/tax|vkn/i, taxNumber],
    [/address/i, syntheticAddress],
  ];
  for (const [pattern, value] of fields) {
    const field = page.getByRole('textbox', { name: pattern });
    await expect(field).toBeVisible({ timeout: 15_000 });
    await field.fill(value);
    await expectSecretValue(field, value, 'A practice field does not match the value entered for this execution.');
  }
  await expect(practice.continueButton).toBeEnabled();
  await practice.continueButton.click({ timeout: 15_000 });
  await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe('Enter your practice details');
}

async function acceptReview(page: Page, taxNumber: string): Promise<void> {
  const reviewItem = (label: string) => page.getByRole('listitem').filter({ hasText: label });
  await expect(reviewItem('Full name').getByText(fullName, { exact: true })).toBeVisible();
  await expect(reviewItem('Accounting practice').getByText(practiceName, { exact: true })).toBeVisible();
  await expect(reviewItem('Tax number (VKN)').getByText(taxNumber, { exact: true })).toBeVisible();
  const agreement = page.getByRole('checkbox', { name: 'Accept the Üstat365 Main Service and User Agreement' });
  await agreement.check();
  await expect(agreement).toBeChecked();
  const createPractice = page.getByRole('button', { name: 'Create my practice', exact: true });
  const practiceResponse = page.waitForResponse(
    (response) => response.url().includes('/api/onboarding/practice') && response.request().method() === 'POST',
    { timeout: 30_000 },
  );
  await createPractice.click({ timeout: 15_000 });
  const response = await practiceResponse;
  expect(response.status(), `Create my practice returned HTTP ${response.status()}.`).toBeLessThan(400);
  await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe('Review your information');
}

async function saveAccountPasswordIfAsked(page: Page, email: string): Promise<void> {
  const password = process.env.AGENTDESK_PASSWORD ?? '';
  if (!password) throw new Error('The account password screen is visible, but AGENTDESK_PASSWORD is empty in .env.');
  const field = page.getByRole('textbox', { name: /^(Password|Şifre)/ });
  const confirm = page.getByRole('textbox', { name: /Confirm|Tekrar/i });
  await expect(field).toBeVisible();
  await field.fill(password);
  if ((await confirm.count()) > 0) await confirm.fill(password);
  const save = page.getByRole('button', { name: /Continue|Save|Create/i });
  await expect(save.first()).toBeEnabled();
  await save.first().click({ timeout: 15_000 });
  markPasswordCollected(email);
  console.info('[signup] Account password screen was saved. The password is not logged.');
}

async function skipAccountingPrograms(page: Page): Promise<void> {
  const heading = await visibleHeading(page);
  if (heading !== 'Connect your accounting programs') {
    console.info(`[signup] Program connection screen already moved to "${heading}".`);
    return;
  }
  const dialog = page.getByRole('dialog', { name: /finish the program connection later/i });
  const skip = page.getByRole('button', { name: 'Skip for now', exact: true });
  if (!(await dialog.isVisible())) {
    if (!(await skip.isVisible())) {
      console.info('[signup] Skip for now is not on the program screen.');
      return;
    }
    await expect(skip).toBeEnabled();
    await skip.click({ timeout: 15_000 });
  }
  const continueSetup = dialog.getByRole('button', { name: 'Continue setup', exact: true });
  try {
    await expect(continueSetup).toBeVisible({ timeout: 5_000 });
  } catch {
    const moved = await visibleHeading(page);
    if (moved !== 'Connect your accounting programs') {
      console.info(`[signup] Program screen moved to "${moved}" without the skip dialog.`);
      return;
    }
    throw new Error('Skip for now did not open the finish-later confirmation.');
  }
  await continueSetup.click({ timeout: 15_000 });
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  console.info('[signup] Confirmed finishing the program connection later.');
}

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

function redactSecrets(value: string): string {
  return redactSensitive(value);
}

async function connectMusavirFromSetup(page: Page): Promise<void> {
  const selectProgram = page.getByRole('button', { name: 'Select program', exact: true });
  await expect(selectProgram).toBeEnabled();
  await selectProgram.click({ timeout: 15_000 });
  const panel = page.getByRole('dialog', { name: 'Manage your programs and connections' });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  const program = panel.getByRole('button', { name: /MüşavirPro/ });
  await expect(program).toBeEnabled();
  if ((await program.getAttribute('aria-expanded')) !== 'true') await program.click({ timeout: 15_000 });

  const apiUrl = panel.getByRole('textbox', { name: /MüşavirPro API URL/ });
  const username = panel.getByRole('textbox', { name: 'Username', exact: true });
  const password = panel.getByRole('textbox', { name: /^Password/ });
  await expect(apiUrl).toBeVisible({ timeout: 15_000 });
  await expect(username).toBeVisible();
  await expect(password).toBeVisible();
  await apiUrl.fill(musavirPro().apiUrl);
  await expectSecretValue(apiUrl, musavirPro().apiUrl, 'MüşavirPro API URL was not entered.');
  await username.fill(musavirPro().username);
  await expectSecretValue(username, musavirPro().username, 'MüşavirPro username was not entered.');
  await password.fill(musavirPro().password);
  await expect.poll(async () => (await password.inputValue()).length > 0).toBe(true);

  const verify = panel.getByRole('button', { name: /Verify connection|Bağlantıyı doğrula/ });
  await expect(verify).toBeEnabled();
  const credentials = page.waitForResponse(
    (response) => response.url().includes('/api/integrations/musavirpro/credentials') && response.request().method() === 'POST',
    { timeout: 30_000 },
  );
  await verify.click({ timeout: 15_000 });
  const response = await credentials;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[musavirpro] Credential request returned HTTP ${status}.`);
  if (status >= 400) {
    const failure = panel.getByText(/could not verify|try again|Check the API URL/i);
    let message = '';
    try {
      await failure.first().waitFor({ state: 'visible', timeout: 10_000 });
      message = redactSecrets(((await failure.first().textContent()) ?? '').replace(/\s+/g, ' ').trim());
    } catch {
      message = '';
    }
    throw new Error(`MüşavirPro verification failed. HTTP ${status}. UI: ${message || 'No form error was shown.'} Response: ${safeBody || '(empty)'}`);
  }
  await expect(panel.getByText(/MüşavirPro is connected and verified|bağlandı ve doğrulandı/i)).toBeVisible({ timeout: 30_000 });
  console.info('[musavirpro] The connection is verified on the page.');
  const close = panel.getByRole('button', { name: 'Close panel', exact: true });
  if (await close.isVisible()) await close.click({ timeout: 15_000 });
}

async function connectGibFromSetup(page: Page): Promise<void> {
  const connectGib = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Connect GİB', level: 3 }) }).getByRole('button', { name: 'Connect', exact: true });
  await expect(connectGib).toBeEnabled();
  await connectGib.click({ timeout: 15_000 });
  const dialog = page.getByRole('dialog', { name: /Interactive Tax Office credentials/ });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const production = dialog.getByRole('radio', { name: 'Production', exact: true });
  await expect(production).toBeVisible();
  if (!(await production.isChecked())) await production.check();
  await expect(production).toBeChecked();
  await expect(dialog.getByText(/production Uyumsoft web-service endpoint/i)).toBeVisible();

  const username = dialog.getByRole('textbox', { name: 'Username', exact: true });
  const password = dialog.getByRole('textbox', { name: /^Password/ });
  await username.fill(gibCredentials().username);
  await expectSecretValue(username, gibCredentials().username, 'GİB username was not entered.');
  await password.fill(gibCredentials().password);
  await expect.poll(async () => (await password.inputValue()).length > 0).toBe(true);
  const start = dialog.getByRole('button', { name: 'Start connection', exact: true });
  await expect(start).toBeEnabled();
  const result = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/api/integrations/uyumsoft/credentials'),
    { timeout: 30_000 },
  );
  await start.click({ timeout: 15_000 });
  const response = await result;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[gib] Credential request returned HTTP ${status}.`);
  if (status >= 400) {
    throw new Error(`GİB verification failed. HTTP ${status}. Response: ${safeBody || '(empty)'}`);
  }
  await expect(dialog.getByText(/connection is ready|You can continue/i)).toBeVisible({ timeout: 30_000 });
  console.info('[gib] Revenue Administration connection is ready.');
  const close = dialog.getByRole('button', { name: /^(Close|Continue)$/ });
  await expect(close.first()).toBeEnabled();
  await close.first().click({ timeout: 15_000 });
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

async function selectMatchingTaxpayer(page: Page): Promise<void> {
  const step = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Select taxpayers', level: 3 }) });
  const opener = step.getByRole('button');
  const before = ((await step.innerText()) ?? '').replace(/\s+/g, ' ').trim();
  if ((await opener.count()) === 0) {
    if (/aktarılıyor|Hazırlanıyor|included|1\s*\/\s*92/i.test(before)) {
      console.info('[taxpayer] Selection already saved.');
      return;
    }
    throw new Error('Taxpayer selection is still waiting and has no action.');
  }
  await opener.first().click({ timeout: 15_000 });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const search = dialog.getByRole('searchbox');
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
  if ((await selectAll.count()) > 0) await expect(selectAll).not.toBeChecked();
  const items = dialog.getByRole('listitem');
  let rowIndex = -1;
  for (let index = 0; index < await items.count(); index += 1) {
    if ((await items.nth(index).innerText()).includes(taxpayerName)) rowIndex = index;
  }
  expect(rowIndex, 'The configured taxpayer must match one row.').toBeGreaterThanOrEqual(0);
  const row = items.nth(rowIndex);
  const rowBox = row.getByRole('checkbox');
  await expect(rowBox).toHaveCount(1);
  if (!(await rowBox.isChecked())) await rowBox.check();
  await expect(rowBox).toBeChecked();
  const pending = dialog.getByText(/\d+ taxpayers will be added/);
  await expect(pending).toBeVisible({ timeout: 15_000 });
  const pendingText = ((await pending.textContent()) ?? '').replace(/\s+/g, ' ').trim();
  if (pendingText !== '1 taxpayers will be added') {
    if ((await selectAll.count()) > 0 && await selectAll.isChecked()) await selectAll.uncheck();
    throw new Error(`Taxpayer selection is not a single record. Pending change: ${pendingText || '(none)'}`);
  }
  await expect(dialog.getByText('92 / 92')).toHaveCount(0);
  console.info('[taxpayer] One configured taxpayer is pending. The portfolio counter stays 0 / 92 until the selection is saved.');

  const username = dialog.getByRole('textbox', { name: /username|user name|kullanıcı/i });
  const password = dialog.getByRole('textbox', { name: /^Password|^Şifre|web servis/i });
  if ((await username.count()) > 0 && (await password.count()) > 0) {
    await username.first().fill(taxpayerWs().username);
    await expectSecretValue(username.first(), taxpayerWs().username, 'Taxpayer web-service username was not entered.');
    await password.first().fill(taxpayerWs().password);
  } else {
    console.info('[taxpayer] This panel has no web-service credential fields. Saving the single portfolio selection.');
  }
  const save = dialog.getByRole('button', { name: 'Save selection', exact: true });
  await expect(save).toBeEnabled();
  await save.click({ timeout: 15_000 });
  const confirm = page.getByRole('dialog', { name: 'Save taxpayer changes?' });
  await expect(confirm).toBeVisible({ timeout: 15_000 });
  await expect(confirm.getByRole('heading', { name: 'To be added (1)', level: 3 })).toBeVisible();
  await expect.poll(async () => confirm.getByText(taxpayerWs().name, { exact: true }).isVisible(), {
    message: 'The confirmation does not list the configured taxpayer.',
  }).toBe(true);
  await expect(confirm.getByRole('listitem')).toHaveCount(1);
  const saveChanges = confirm.getByRole('button', { name: 'Save changes', exact: true });
  await expect(saveChanges).toBeEnabled();
  const host = apiHost();
  const result = page.waitForResponse(
    (response) => ['POST', 'PUT', 'PATCH'].includes(response.request().method()) && response.url().includes(host),
    { timeout: 30_000 },
  );
  await saveChanges.click({ timeout: 15_000 });
  const response = await result;
  const status = response.status();
  const safeBody = redactSecrets(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  console.info(`[taxpayer] Save changes returned HTTP ${status}.`);
  if (status >= 400) {
    throw new Error(`Taxpayer selection was not saved. HTTP ${status}. Response: ${safeBody || '(empty)'}`);
  }
  await expect(confirm).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('dialog', { name: 'MüşavirPro taxpayers' })).toBeHidden({ timeout: 30_000 });
  const stepText = ((await step.innerText()) ?? '').replace(/\s+/g, ' ').trim();
  console.info(`[taxpayer] After save: ${redactSecrets(stepText)}`);
  if (/92\s*\/\s*92/.test(stepText)) {
    throw new Error('Saving the filtered row selected all 92 taxpayers.');
  }
}

async function completeRegistration(page: Page, email: string, taxNumber: string): Promise<void> {
  let setupConnected = false;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const title = await visibleHeading(page);
    console.info(`[signup] Screen: ${title}`);

    if (title === 'Overview') return;

    if (title === 'Your setup is complete') {
      const finish = page.getByRole('button', { name: /Enter Üstat365|Continue|Go to overview|Finish/i });
      await expect(finish.first()).toBeEnabled();
      await finish.first().click({ timeout: 15_000 });
      await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible({ timeout: 60_000 });
      return;
    }

    if (title === 'What should we call you?') {
      const identity = new IdentityPage(page);
      await identity.expectReady();
      await identity.enterFullName(fullName);
      await identity.continue();
      await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }

    if (title === 'Enter your practice details') {
      await fillPractice(page, taxNumber);
      continue;
    }

    if (title === 'Review your information') {
      await acceptReview(page, taxNumber);
      continue;
    }

    if (title === 'Add a phone number' || title === 'Add an email address') {
      const skip = page.getByRole('button', { name: /Skip for now|Continue later|Continue setup/ });
      await expect(skip.first()).toBeEnabled();
      await skip.first().click({ timeout: 15_000 });
      const confirm = page.getByRole('button', { name: 'Continue setup', exact: true });
      if ((await confirm.count()) > 0 && await confirm.isVisible()) {
        await confirm.click({ timeout: 15_000 });
      }
      await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }

    if (/create a password|set your password/i.test(title)) {
      await saveAccountPasswordIfAsked(page, email);
      await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }

    if (title === 'Select your accounting program' || title === 'Review your taxpayer list') {
      if (!setupConnected) {
        if (await page.getByText('MüşavirPro is connected').isVisible()) {
          console.info('[musavirpro] Already connected on this account.');
        } else {
          await connectMusavirFromSetup(page);
        }
        const gibStep = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Connect GİB', level: 3 }) });
        await expect(gibStep).toBeVisible({ timeout: 15_000 });
        const gibConnect = gibStep.getByRole('button', { name: 'Connect', exact: true });
        if ((await gibConnect.count()) === 0) {
          console.info('[gib] Connect is not offered. The GİB step is already complete.');
        } else {
          await connectGibFromSetup(page);
        }
        await selectMatchingTaxpayer(page);
        setupConnected = true;
      }
      const current = await visibleHeading(page);
      if (current !== title) continue;
      const proceed = page.getByRole('button', { name: /^(Continue|Go to overview|Finish setup|Complete setup)$/i });
      if ((await proceed.count()) > 0 && await proceed.first().isVisible()) {
        await proceed.first().click({ timeout: 15_000 });
        await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe(title);
        continue;
      }
      const labels = (await page.locator('main').getByRole('button').allInnerTexts())
        .map((label) => label.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      throw new Error(`Setup is still on "${current}". Buttons: ${labels.join(' | ') || '(none)'}`);
    }

    if (title === 'Transferring your taxpayers to Üstat365') {
      console.info('[taxpayer] Waiting for the portfolio transfer to finish.');
      await expect.poll(() => visibleHeading(page), { timeout: 180_000 }).not.toBe(title);
      continue;
    }

    if (title === 'Connect your accounting programs') {
      await skipAccountingPrograms(page);
      await expect.poll(() => visibleHeading(page), { timeout: 30_000 }).not.toBe(title);
      continue;
    }

    if (/Interactive Tax Office|taxpayer list|GİB|GIB/i.test(title)) {
      throw new Error(`Registration is blocked on "${title}". Office and taxpayer connections are outside this test.`);
    }

    throw new Error(`Unexpected registration screen: ${title}.`);
  }

  throw new Error('Registration did not reach Overview.');
}

async function expectOverview(page: Page): Promise<void> {
  const home = new HomePage(page);
  await expect(home.overview).toBeVisible({ timeout: 30_000 });
  await expect(page).not.toHaveURL(/onboarding=/, { timeout: 30_000 });
  const signedIn = page.getByRole('button', { name: 'Sign out', exact: true })
    .or(page.getByRole('button', { name: 'Open menu', exact: true }));
  await expect(signedIn.first()).toBeVisible();
}

async function signOut(page: Page): Promise<void> {
  const sample = page.getByRole('dialog', { name: /Review and transfer documents/i });
  if (await sample.isVisible()) {
    await sample.getByRole('button', { name: 'Close panel', exact: true }).click({ timeout: 15_000 });
    await expect(sample).toBeHidden({ timeout: 15_000 });
  }
  const signOutButton = page.getByRole('button', { name: /Sign out|Log out|Çıkış/i })
    .or(page.getByRole('menuitem', { name: /Sign out|Log out|Çıkış/i }));
  if (!(await signOutButton.first().isVisible())) {
    const menu = page.getByRole('button', { name: 'Open menu', exact: true });
    if (await menu.isVisible()) await menu.click({ timeout: 15_000 });
    const account = page.getByRole('button', { name: 'Open account and plan menu' });
    await expect(account).toBeVisible({ timeout: 15_000 });
    await account.click({ timeout: 15_000 });
  }
  await expect(signOutButton.first()).toBeVisible({ timeout: 15_000 });
  await signOutButton.first().click({ timeout: 15_000 });
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/, { timeout: 30_000 });
  await page.goto('/belgeler');
  await expect(page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toHaveCount(0);
}

async function signInSameAccount(page: Page, email: string): Promise<void> {
  const emailSignIn = await openEmailStep(page);
  await emailSignIn.enterEmail(email);
  await expectSecretValue(emailSignIn.emailAddress, email, 'Sign-in does not use the registration mailbox.');
  console.info('[signup] Sign-in uses the registration mailbox.');
  const passwordField = page.getByRole('textbox', { name: /^(Password|Şifre)/ });
  const accountPassword = process.env.AGENTDESK_PASSWORD ?? '';
  if ((await passwordField.count()) > 0) {
    if (!accountPassword) throw new Error('Sign-in shows a password field, but AGENTDESK_PASSWORD is empty in .env.');
    await passwordField.fill(accountPassword);
    const submit = page.getByRole('button', { name: /Sign in|Log in|Giriş/i });
    await expect(submit.first()).toBeEnabled();
    await submit.first().click({ timeout: 15_000 });
    console.info('[signup] Submitted sign-in. The password is not logged.');
    return;
  }
  await emailSignIn.sendCodeAndRequireSuccess();
  await waitForManualCode(page, email, 'sign-in');
}

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('new account reaches Overview, signs out, and signs in again', async ({ page }) => {
    test.setTimeout(1_200_000);
    const email = emailForExecution(test.info().testId, test.info().retry);
    const sameEmail = emailForExecution(test.info().testId, test.info().retry);
    expect(sameEmail, 'This execution must keep one mailbox.').toBe(email);
    const taxNumber = syntheticVkn();
    rememberSensitive(email);
    rememberSensitive(taxNumber);
    test.info().annotations.push({ type: 'account-email', description: 'mailbox allocated for this execution' });
    console.info('[signup] This execution uses one mailbox for sign-up and sign-in.');

    const emailSignIn = await openEmailStep(page);
    await emailSignIn.enterEmail(email);
    await emailSignIn.sendCodeAndRequireSuccess();
    await waitForManualCode(page, email, 'registration');

    await completeRegistration(page, email, taxNumber);
    await expectOverview(page);
    await page.screenshot({ path: join(process.cwd(), 'test-results', 'signup-overview.png'), fullPage: true });
    console.info('[signup] Overview is visible.');

    await signOut(page);
    console.info('[signup] Signed out. Overview is not available.');

    await signInSameAccount(page, email);
    await expectOverview(page);
    await page.screenshot({ path: join(process.cwd(), 'test-results', 'signin-overview.png'), fullPage: true });
    console.info('[signup] Sign-in returned to Overview.');
});
