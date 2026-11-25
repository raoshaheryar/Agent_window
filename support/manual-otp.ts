import type { Page } from '@playwright/test';

/**
 * Stops on the OTP screen for a person to type the code in the browser.
 * Does nothing with a code of its own, and does not submit verification.
 * Non-interactive runs (CI, or this agent shell) record that and return
 * so the assertions above can finish.
 */
export async function pauseForManualOtp(page: Page): Promise<void> {
  const interactive = !process.env.CI && Boolean(process.stdin.isTTY);

  if (!interactive) {
    console.info(
      '[otp] Verification screen is ready. No OTP was entered or submitted. Run this test in a headed terminal to type the code yourself.',
    );
    return;
  }

  console.info('[otp] Type the email code in the browser, then resume the inspector. This test will not fill or bypass it.');
  await page.pause();
}
