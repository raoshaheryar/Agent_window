import { expect, type Locator, type Page } from '@playwright/test';

export class WelcomePage {
  readonly page: Page;
  readonly continueButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.continueButton = page.getByRole('button', { name: /^(Devam et|Continue)$/ });
  }

  async open(): Promise<void> {
    await this.page.goto('/');
    await expect(this.page).toHaveURL(/[?&]onboarding=welcome(?:&|$)/);
    await expect(this.continueButton).toBeVisible();
  }

  async continue(): Promise<void> {
    await this.continueButton.click({ timeout: 15_000 });
    await expect(this.page).toHaveURL(/[?&]onboarding=entry-method(?:&|$)/);
  }
}
