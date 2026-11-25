import { expect, type Locator, type Page } from '@playwright/test';
import { expectSecretValue } from '../support/expect-secret';

const SYNTHETIC_ADDRESS = 'Test Neighbourhood, Test Street 1, Test District, Test City';

export class PracticeDetailsPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly solePractice: Locator;
  readonly continueButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'Enter your practice details' });
    this.solePractice = page.getByRole('radio', { name: 'Sole practice / self-employed', exact: true });
    this.continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  }

  async expectTypeChoice(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.page.getByRole('group', { name: 'Choose your practice type' })).toBeVisible();
    await expect(this.solePractice).toBeVisible();
    await expect(this.page.getByRole('radio', { name: 'Company / legal entity', exact: true })).toBeVisible();
  }

  async selectSolePractice(): Promise<void> {
    await this.solePractice.check();
    await expect(this.solePractice).toBeChecked();
  }

  async fieldLabels(): Promise<string[]> {
    const labels = await this.page.getByRole('textbox').evaluateAll((elements) =>
      elements.map((element) => {
        const input = element as HTMLInputElement;
        const explicit = input.labels?.[0]?.textContent
          || (input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent : '')
          || input.getAttribute('aria-label')
          || input.placeholder
          || '';
        return explicit.replace(/\s+/g, ' ').trim();
      }),
    );
    console.info(`[practice] Fields after selecting sole practice: ${labels.join(' | ') || '(none)'}`);
    return labels;
  }

  async fillVisibleDetails(taxNumber: string): Promise<string[]> {
    const labels = await this.fieldLabels();
    const boxes = this.page.getByRole('textbox');
    const filled: string[] = [];

    for (let index = 0; index < labels.length; index += 1) {
      const label = labels[index];
      const box = boxes.nth(index);
      if (/mersis/i.test(label)) continue;

      let value = '';
      if (/address/i.test(label)) value = SYNTHETIC_ADDRESS;
      else if (/tax|vkn/i.test(label)) value = taxNumber;
      else if (/practice name|legal title/i.test(label)) value = 'Test Practice';
      else if ((await box.getAttribute('aria-required')) === 'true' || (await box.getAttribute('required')) !== null) {
        throw new Error(`The practice form has an unrecognized required field: ${label}`);
      } else {
        continue;
      }

      await box.fill(value);
      await expectSecretValue(box, value, 'A practice field does not match the value entered for this execution.');
      filled.push(label);
    }

    await expect(this.continueButton).toBeEnabled();
    return filled;
  }

  async continue(): Promise<void> {
    await this.continueButton.click();
    await expect(this.heading).toBeHidden();
  }
}
