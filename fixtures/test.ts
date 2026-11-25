import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const failedRequests: string[] = [];

    page.on('requestfailed', (request) => {
      const message = `${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'request failed'}`;
      failedRequests.push(message);
      console.error(`[network] ${message}`);
    });

    page.on('response', (response) => {
      if (response.status() < 400) return;
      const message = `${response.status()} ${response.request().method()} ${response.url()}`;
      failedRequests.push(message);
      console.error(`[http] ${message}`);
    });

    page.on('pageerror', (error) => {
      console.error(`[pageerror] ${error.message}`);
    });

    await use(page);

    if (failedRequests.length > 0 && testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach('failed-network', {
        body: failedRequests.join('\n'),
        contentType: 'text/plain',
      });
    }
  },
});

export { expect };
