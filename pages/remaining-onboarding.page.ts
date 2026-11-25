import { expect, type Page } from '@playwright/test';

const SKIP_HEADINGS = ['Add a phone number', 'Add an email address', 'Connect your accounting programs'];

export class RemainingOnboardingPage {
  constructor(private readonly page: Page) {}

  async completeWithoutCredentials(expectedTexts: string[]): Promise<string> {
    for (let step = 0; step < 6; step += 1) {
      const heading = this.page.getByRole('heading').first();
      await expect(heading).toBeVisible();
      const title = ((await heading.textContent()) ?? '').trim();
      console.info(`[onboarding] Screen: ${title}.`);

      if (title === 'Your setup is complete' || title === 'Overview') return title;
      if (title === 'Review your information') {
        for (const text of expectedTexts) {
          await expect(this.page.getByText(text)).toBeVisible();
        }
        await this.clickNamed('Create my practice', 'Continue');
        continue;
      }
      if (SKIP_HEADINGS.includes(title)) {
        await this.clickNamed('Skip for now', 'Continue later', 'Continue setup');
        const confirm = this.page.getByRole('button', { name: 'Continue setup', exact: true });
        if (await confirm.isVisible().catch(() => false)) await confirm.click();
        continue;
      }

      throw new Error(`Unexpected onboarding screen: ${title}`);
    }

    throw new Error('Onboarding did not reach a completed screen.');
  }

  private async clickNamed(...names: string[]): Promise<void> {
    for (const name of names) {
      const button = this.page.getByRole('button', { name, exact: true });
      if (await button.isVisible().catch(() => false) && await button.isEnabled().catch(() => false)) {
        await button.click();
        return;
      }
    }
    throw new Error(`None of these buttons were available: ${names.join(', ')}`);
  }
}
