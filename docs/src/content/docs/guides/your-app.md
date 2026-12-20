---
title: Set it up for your app
description: Tell Autocue how to start your app, when it is ready, and how to sign in.
---

Autocue opens your app in a browser and uses it as a person would, so your app's code does not have to change. All it needs is an address. If your app has to be started, loads slowly or needs a sign-in, a config file tells Autocue what to do.

`autocue init` writes a small one for you, with the address. This longer one also starts the app, waits for its heading, and names it on the demo's page:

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

`defineConfig` only adds types, so a plain object works too. The file can be `autocue.config.ts`, `.mts`, `.mjs`, `.js` or `.json`. Autocue looks for it in the current directory and the ones above it, up to the root of the repository.

## Start the app

`serve` is the command that starts your app. Autocue runs it when nothing answers at `url`, and stops it after the recording. If your app is already running, Autocue uses it and leaves it alone.

What the command prints goes to `serve.log` in the output directory. Look there first when the app does not start.

## Know when it is ready

By default, your app counts as ready when the page has loaded and stopped changing, or 5 seconds after it loads if it never stops. That is enough for most apps. If yours loads data after that, name an element that only shows once the app is usable:

```ts
ready: '[data-testid=dashboard]',
```

The element must be visible. An empty list has no height, so it does not count.

The recording opens after this point, so viewers do not watch your app load. Use `--keep-boot` when loading is what you want to show. It only works in a flow with no setup steps, as the video starts after those.

## Sign in

Each recording starts in an empty browser, so your app sees a visitor who is signed out. There are three ways to sign in, and none of them puts a password in a flow.

**Keep a browser profile.** Use this when a person has to sign in. Sign in once in a window, then use the same profile for each recording:

```bash
autocue open --manual --profile .autocue-profile
# Sign in in the window, then close it.
autocue record demo.flow.mjs --profile .autocue-profile
```

Keep the profile out of git, as it holds your sign-in.

**Use a Playwright storage state.** Use this when your Playwright tests already save one:

```ts
browser: { storageState: 'playwright/.auth/user.json' },
```

**Sign in in a setup step.** Use this when your app has a login for tests. A step with `setup: true` runs off camera, and it can read the token from the environment:

```js
{
  name: 'Sign in',
  setup: true,
  run: async ({ page }) => {
    const login = new URL('/api/test-login', page.url()).href;
    await page.request.post(login, { data: { token: process.env.TEST_LOGIN_TOKEN } });
    await page.reload();
  },
},
```

## Hide what should not be in the video

A chat bubble or a cookie banner can sit on top of what you want to show. `css` adds styles to the page while it is recorded, and nowhere else:

```ts
css: '.chat-widget, .cookie-banner { display: none; }',
```

These styles do not reach Autocue's own cursor and titles. They also do not apply when you [record your own screen](../record-yourself/).

Autocue asks your app for reduced motion while it records. An animation that your app turns off for people who prefer that does not show in the video.

## Say what was recorded

Someone who watches the demo later may want to know which version they are looking at. `app`, `services` and `inspect` add that to the demo's page:

```ts
app: { name: 'My app', version: '2.4.0', environment: 'staging' },
services: { api: 'https://api.staging.example.com' },
inspect: async ({ page }) => ({
  build: await page.locator('meta[name=build]').getAttribute('content'),
}),
```

`inspect` runs when the recording stops, so it can read facts from the app itself. If it fails, Autocue warns you, and the page leaves those facts out.

See [Configuration](../../reference/config/) for every setting.
