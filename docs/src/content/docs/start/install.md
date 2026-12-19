---
title: Install
description: What Autocue needs, and how to install it.
---

Autocue is a command line tool that records demos of web apps. It runs on your computer, in the project of the app you want to show.

You don't need an account. Your recordings and the pages you make from them stay on your computer unless you choose to [publish](../publish/) or [upload](../../guides/sharing/#upload-it-to-your-own-bucket) them.

## What you need

- [Node.js](https://nodejs.org) 22.18 or later. It runs flows written in TypeScript without a build.
- [ffmpeg](https://ffmpeg.org), which makes the video. Install it with `brew install ffmpeg` on macOS, or `sudo apt install ffmpeg` on Debian and Ubuntu.

Autocue is tested on macOS and meant to work on Linux. Windows is untested.

## Add it to your project

Install the package, then the browser it records with:

```bash
npm install --save-dev @dxos/autocue
npx playwright install chromium
```

pnpm, Yarn and Bun work too.

These docs write `autocue` for short. In your project, type `npx autocue`.

## Check it

`doctor` checks that everything Autocue needs is there:

```bash
autocue doctor
```

```text
✓ ffmpeg: 9.0.2
✓ Chromium: installed
✓ config: none, so every setting is the default
✓ app: no `url` in the config
ready to record
```

Autocue looks for ffmpeg on your `PATH`. To use another copy, set `FFMPEG_PATH`.

Next, [make a demo with your agent](../first-demo/).
