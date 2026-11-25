import { expect, type Locator, type Page } from '@playwright/test';

export class EntryMethodPage {
  readonly page: Page;
  readonly englishLanguage: Locator;
  readonly continueWithEmail: Locator;
  readonly heading: Locator;

  constructor(page: Page) {
    this.page = page;
    // Visible label is "EN"; the accessible name is "English".
    this.englishLanguage = page.getByRole('button', { name: 'English', exact: true });
    this.continueWithEmail = page.getByRole('button', { name: 'Continue with email', exact: true });
    this.heading = page.getByRole('heading', { name: 'How would you like to continue?' });
  }

  async selectEnglish(): Promise<void> {
    await expect(this.englishLanguage).toBeVisible();
    await expect(this.englishLanguage).toHaveText('EN');
    await this.englishLanguage.click({ timeout: 15_000 });
    await expect(this.englishLanguage).toHaveAttribute('aria-pressed', 'true');
    await expect(this.heading).toBeVisible();
  }

  async chooseEmail(): Promise<void> {
    await this.continueWithEmail.click({ timeout: 15_000 });
    await expect(this.page).toHaveURL(/[?&]onboarding=email(?:&|$)/);
  }
}
