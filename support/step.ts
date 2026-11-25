import { test, type Page } from '@playwright/test';

export async function step(page: Page, title: string, action: () => Promise<void>): Promise<void> {
  await test.step(title, async () => {
    try {
      await action();
    } catch (error) {
      const screenshotPath = testInfoSafeName(title);
      const file = test.info().outputPath(screenshotPath);
      await page.screenshot({ path: file, fullPage: true }).catch((screenshotError: unknown) => {
        console.error(`[screenshot] Could not capture "${title}".`, screenshotError);
      });
      await test.info().attach(`failure-${screenshotPath}`, {
        path: file,
        contentType: 'image/png',
      }).catch(() => undefined);
      console.error(`[step] ${title}`, error);
      throw error;
    }
  });
}

function testInfoSafeName(title: string): string {
  return `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`;
}
