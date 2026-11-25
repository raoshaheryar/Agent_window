import { expect, type Locator, type Page } from '@playwright/test';
import { expectSecretValue } from '../support/expect-secret';

type AuthPost = {
  status: number;
  otp: boolean;
};

export class EmailSignInPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly emailAddress: Locator;
  readonly sendCode: Locator;
  readonly emailError: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'What is your email address?' });
    this.emailAddress = page.getByRole('textbox', { name: 'Email address' });
    this.sendCode = page.getByRole('button', { name: 'Send code', exact: true });
    this.emailError = page.locator('#email-error');
  }

  async expectReady(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.emailAddress).toBeVisible();
    await expect(this.emailAddress).toBeEditable();
  }

  async enterEmail(email: string): Promise<void> {
    await this.emailAddress.fill(email);
    await expectSecretValue(this.emailAddress, email, 'Email field does not match the mailbox for this execution.');
    await expect(this.sendCode).toBeEnabled();
  }

  async sendCodeAndRequireSuccess(): Promise<Date> {
    const sentAt = new Date();
    const posts: AuthPost[] = [];
    const onResponse = (response: Response) => {
      const request = response.request();
      if (request.method() !== 'POST' || !/\/api\/(auth|onboarding)\//.test(response.url())) {
        return;
      }
      const entry: AuthPost = {
        status: response.status(),
        otp: /email-otp|\/otp|sign-in/i.test(response.url()),
      };
      posts.push(entry);
      console.info(`[otp-request] HTTP ${entry.status}.`);
    };

    this.page.on('response', onResponse);
    try {
      await this.sendCode.click();
      const limited = this.page.getByRole('alert').filter({ hasText: /too many requests/i });
      if (await limited.isVisible()) {
        console.info('[otp-request] Send code is rate limited. Waiting before one retry.');
        await limited.waitFor({ state: 'hidden', timeout: 90_000 }).catch(() => undefined);
        await this.sendCode.click();
      }
      await expect(this.page).toHaveURL(/[?&]onboarding=email-code(?:&|$)/, { timeout: 20_000 });
      await expect(this.emailError).toHaveCount(0);
    } catch {
      const status = posts.find((post) => post.otp)?.status ?? posts.at(-1)?.status;
      console.error(`[otp-request] Send code did not reach the verification screen. HTTP ${status ?? 'no response'}.`);
      throw new Error('Send code did not reach the verification screen.');
    } finally {
      this.page.off('response', onResponse);
    }

    const otpPost = posts.find((post) => post.otp) ?? posts.at(-1);

    expect(otpPost, 'Expected an OTP request.').toBeTruthy();
    expect(otpPost!.status, 'OTP request was not successful.').toBeLessThan(400);
    return sentAt;
  }
}
