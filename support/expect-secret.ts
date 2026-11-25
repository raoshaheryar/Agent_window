import { expect, type Locator } from '@playwright/test';

export async function expectSecretValue(locator: Locator, expected: string, message: string): Promise<void> {
  await expect.poll(async () => {
    try {
      return (await locator.inputValue()) === expected;
    } catch {
      return false;
    }
  }, { message }).toBe(true);
}
