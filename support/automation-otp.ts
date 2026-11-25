import { type Page } from '@playwright/test';
import { EmailCodePage } from '../pages/email-code.page';
import { pauseForManualOtp } from './manual-otp';

export function readAutomationOtp(): string | undefined {
  const value = process.env.AUTOMATION_OTP?.trim() ?? '';
  if (!/^\d{6}$/.test(value)) return undefined;
  return value;
}

export async function submitVerificationCode(page: Page, email: string): Promise<void> {
  const emailCode = new EmailCodePage(page);
  await emailCode.expectReady(email);
  const code = readAutomationOtp();
  if (!code) {
    if (process.env.CI || !process.stdin.isTTY) {
      throw new Error('AUTOMATION_OTP is not set. Enter the verification code in an interactive browser session.');
    }
    await pauseForManualOtp(page);
    return;
  }
  await emailCode.submitCode(code);
}
