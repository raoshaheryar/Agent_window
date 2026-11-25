import { expect, type Locator, type Page } from '@playwright/test';
import { expectSecretValue } from '../support/expect-secret';

export class EmailCodePage {
  readonly page: Page;
  readonly heading: Locator;
  readonly sentConfirmation: Locator;
  readonly verificationCode: Locator;
  readonly verifyAndContinue: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'Enter the code sent to your email' });
    this.sentConfirmation = page.getByText(/We sent the code to .+/);
    this.verificationCode = page.getByRole('textbox', { name: 'Verification code' });
    this.verifyAndContinue = page.getByRole('button', { name: 'Verify and continue', exact: true });
  }

  async expectReady(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    const at = normalized.lastIndexOf('@');
    const local = normalized.slice(0, at);
    const domain = normalized.slice(at + 1);
    const masked = `${local.slice(0, Math.min(2, local.length))}•••@${domain}`;

    await expect(this.page).toHaveURL(/[?&]onboarding=email-code(?:&|$)/);
    await expect(this.heading).toBeVisible();
    await expect.poll(async () => ((await this.sentConfirmation.textContent()) ?? '').includes(masked), {
      message: 'The code screen does not confirm the mailbox for this execution.',
    }).toBe(true);
    await expect(this.verificationCode).toBeVisible();
    await expect(this.verificationCode).toHaveValue('');
    await expect(this.verifyAndContinue).toBeVisible();
    await expect(this.verifyAndContinue).toBeDisabled();
  }

  async submitCode(code: string): Promise<void> {
    await this.verificationCode.fill(code);
    await expectSecretValue(this.verificationCode, code, 'Verification code was not entered.');
    await expect(this.verifyAndContinue).toBeEnabled();
    await this.verifyAndContinue.click({ timeout: 15_000 });
  }
}
