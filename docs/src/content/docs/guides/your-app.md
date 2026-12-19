---
title: Set it up for your app
description: Start the app, know when it is ready, and sign in.
---

Autocue opens your app in a browser and uses it as a person would, so the app's code does not have to change. All it needs is the address. A config file can tell it more. It looks for `autocue.config.ts`, `.mts`, `.mjs`, `.js` or `.json` in the current directory and the ones above it, up to the root of the repository.

```ts
// autocue.config.ts
import { defineConfig } from '@dxos/autocue';

export default defineConfig({
  url: 'http://localhost:3000',
  serve: { command: 'npm run dev' },
  ready: 'main h1',
  app: { name: 'My app', environment: 'local' },
});
```

`defineConfig` only adds types. A plain object works too.

## Start the app

With `serve`, Autocue starts your app when `url` does not answer, and stops it after the recording. When the app is already running, Autocue uses it and leaves it alone.

What the command prints goes to `serve.log` in the output directory.

## Know when it is ready

By default, the app is ready when the page has loaded and stopped changing. That is enough for most apps. If yours loads data after that, name a selector that appears only when it is usable:

```ts
ready: '[data-testid=dashboard]',
```

The element must be visible. An empty list has no height, so it does not count.

The recording opens after this point, so viewers do not watch your app load. Pass `--keep-boot` when loading is what you want to show.

## Sign in

There are three ways, and none puts a password in a flow.

**Keep a browser profile.** Sign in once by hand, then reuse the profile:

```bash
autocue open --manual --profile .autocue-profile
# Sign in in the window, then close it.
autocue record demo.flow.mjs --profile .autocue-profile
```

Keep the profile out of git, as it holds your session.

**Use a Playwright storage state.** If your tests already save one, point to it:

```ts
browser: { storageState: 'playwright/.auth/user.json' },
```

**Do it in a setup step.** This suits an app with a test login. A step with `setup: true` runs off camera, and it can read the environment:

```js
{
  name: 'Sign in',
  setup: true,
  run: async ({ page }) => {
    await page.request.post('/api/test-login', { data: { token: process.env.TEST_LOGIN_TOKEN } });
    await page.reload();
  },
},
```

## Hide what should not be in frame

`css` is added to the recorded page only:

```ts
css: '.chat-widget, .cookie-banner { display: none; }',
```

Autocue draws its cursor and titles in a layer of their own, so your styles do not change them and theirs do not change your app. They work under a strict content security policy, and stay above dialogs.

## Say what was recorded

`app`, `services` and `inspect` add facts to the demo's page, so that a viewer knows what they are looking at:

```ts
app: { name: 'My app', version: '2.4.0', environment: 'staging' },
services: { api: 'https://api.staging.example.com' },
inspect: async ({ page }) => ({
  build: await page.locator('meta[name=build]').getAttribute('content'),
}),
```

[Every setting](../../reference/config/) is in the reference.
