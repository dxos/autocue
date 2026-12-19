import { defineConfig } from 'autocue-cli';

export default defineConfig({
  url: 'http://127.0.0.1:4321',
  serve: { command: 'node serve.mjs' },
  ready: 'form',
  app: { name: 'Todo', environment: 'local' },
  services: { storage: 'localStorage' },
  inspect: async ({ page }) => ({
    'open tasks': await page
      .locator('#count')
      .textContent({ timeout: 500 })
      .catch(() => null),
  }),
});
