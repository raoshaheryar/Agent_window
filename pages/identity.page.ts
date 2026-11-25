import { expect, type Locator, type Page } from '@playwright/test';
import { expectSecretValue } from '../support/expect-secret';

export class IdentityPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly fullName: Locator;
  readonly continueButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'What should we call you?' });
    this.fullName = page.getByRole('textbox', { name: 'Full name' });
    this.continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  }

  async expectReady(): Promise<void> {
    await expect(this.page).toHaveURL(/[?&]onboarding=identity(?:&|$)/);
    await expect(this.heading).toBeVisible();
    await expect(this.fullName).toBeEditable();
    await expect(this.continueButton).toBeDisabled();
  }

  async enterFullName(fullName: string): Promise<void> {
    await this.fullName.fill(fullName);
    await expectSecretValue(this.fullName, fullName, 'Full name was not entered.');
    await expect(this.continueButton).toBeEnabled();
  }

  async continue(): Promise<void> {
    await this.continueButton.click({ timeout: 15_000 });
    await expect(this.page).not.toHaveURL(/[?&]onboarding=identity(?:&|$)/);
  }
}
