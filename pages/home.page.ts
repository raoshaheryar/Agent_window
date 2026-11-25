import { expect, type Locator, type Page } from '@playwright/test';

export class HomePage {
  readonly page: Page;
  readonly overview: Locator;

  constructor(page: Page) {
    this.page = page;
    this.overview = page.getByRole('heading', { name: 'Overview', level: 1 });
  }

  async expectSignedIn(): Promise<void> {
    await expect(this.page).not.toHaveURL(/onboarding=/);
    await expect(this.overview).toBeVisible();
  }
}
