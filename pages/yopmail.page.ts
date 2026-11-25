import { expect, type Page } from '@playwright/test';
import { expectSecretValue } from '../support/expect-secret';

const CODE_LINE = /(?:^|\n)(\d{6})(?:\n|$)/;
const MAIL_DATE = /[A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4} \d{1,2}:\d{2}:\d{2} [AP]M/;
const CAPTCHA_TEXT = /captcha|not a robot|verify you are human|verify you.?re human/i;

export class YopmailPage {
  private captchaHandled = false;

  constructor(private readonly page: Page) {}

  async readLatestCode(emailAddress: string, sentAfter: Date): Promise<string> {
    const login = emailAddress.split('@')[0]?.trim().toLowerCase() ?? '';
    expect(login, 'Yopmail address is missing a mailbox name.').not.toBe('');

    await this.page.goto(`https://yopmail.com/en/?login=${encodeURIComponent(login)}`, {
      waitUntil: 'domcontentloaded',
    });
    await expectSecretValue(this.page.locator('#login'), login, 'Inbox login does not match the mailbox.');
    await this.passCaptcha();

    let latestCode = '';
    await expect.poll(async () => {
      await this.passCaptcha();
      await this.refreshInbox();
      const code = await this.codeFromNewestMail(sentAfter);
      if (!/^\d{6}$/.test(code)) return false;
      latestCode = code;
      return true;
    }, {
      message: 'The newest message did not contain a 6-digit code.',
      timeout: 90_000,
      intervals: [5_000],
    }).toBe(true);

    console.info('[yopmail] Read a 6-digit code. The code is not logged.');
    return latestCode;
  }

  private async passCaptcha(): Promise<void> {
    if (!(await this.captchaVisible())) return;

    const simpleContinue = this.page.getByRole('button', { name: /^(continue|agree|accept|ok)$/i });
    if (await simpleContinue.isVisible().catch(() => false)) {
      await simpleContinue.click();
      if (!(await this.captchaVisible())) {
        console.info('[yopmail] Dismissed the inbox prompt.');
        return;
      }
    }

    if (this.captchaHandled) {
      throw new Error('Yopmail captcha is still blocking the inbox after it was resumed.');
    }
    this.captchaHandled = true;

    console.info('[yopmail] Captcha is blocking the inbox. Complete it in the visible Chromium window, then press Resume in the Playwright inspector. The code will not be guessed.');
    await this.page.bringToFront();
    if (process.env.CI) {
      throw new Error('Yopmail captcha is blocking the inbox. Complete it in a headed local run.');
    }
    await this.page.pause();
  }

  private async captchaVisible(): Promise<boolean> {
    const challenge = this.page.locator(
      'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], iframe[title*="captcha" i]',
    );
    if (await challenge.count()) return true;

    const texts = [await this.page.locator('body').innerText().catch(() => '')];
    for (const frame of this.page.frames()) {
      texts.push(await frame.locator('body').innerText({ timeout: 1_000 }).catch(() => ''));
    }
    return texts.some((text) => CAPTCHA_TEXT.test(text));
  }

  private async refreshInbox(): Promise<void> {
    const refresh = this.page.locator('#refresh');
    if (await refresh.isVisible().catch(() => false)) {
      await refresh.click();
      return;
    }
  }

  private async codeFromNewestMail(sentAfter: Date): Promise<string> {
    const inbox = this.page.frame({ name: 'ifinbox' });
    if (!inbox) return '';

    const label = await inbox.evaluate(() => {
      const button = document.querySelector('button');
      if (!button) return '';
      const text = (button.innerText || '').replace(/\s+/g, ' ').trim();
      button.click();
      return text;
    }).catch(() => '');
    if (!label || CAPTCHA_TEXT.test(label)) return '';

    const body = await this.mailText();
    if (!body || CAPTCHA_TEXT.test(body)) return '';

    const receivedAt = parseMailDate(body) ?? clockOnSameDay(label, sentAfter);
    const fresh = receivedAt !== null && receivedAt.getTime() >= sentAfter.getTime() - 120_000;
    if (!fresh) return '';

    return body.match(CODE_LINE)?.[1] ?? '';
  }

  private async mailText(): Promise<string> {
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      for (const name of ['ifmobmail', 'ifmail']) {
        const frame = this.page.frame({ name });
        if (!frame) continue;
        const text = await frame.locator('body').innerText({ timeout: 1_000 }).catch(() => '');
        if (CODE_LINE.test(`\n${text}\n`) || MAIL_DATE.test(text) || CAPTCHA_TEXT.test(text)) return text;
      }
      await this.page.waitForTimeout(250);
    }
    return '';
  }
}

function parseMailDate(text: string): Date | null {
  const match = text.match(MAIL_DATE);
  if (!match) return null;
  const parsed = new Date(match[0]);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function clockOnSameDay(label: string, sentAfter: Date): Date | null {
  const match = label.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!match) return null;
  const received = new Date(sentAfter);
  received.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return received;
}
