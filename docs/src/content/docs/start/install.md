---
title: Install
description: What Autocue needs, and how to install it.
---

## What you need

- [Node.js](https://nodejs.org) 22.18 or later, which runs TypeScript flows without a build.
- [ffmpeg](https://ffmpeg.org), which makes the video. Use `brew install ffmpeg` on macOS, or `sudo apt install ffmpeg` on Debian and Ubuntu.
- [pnpm](https://pnpm.io), to build Autocue itself.

Autocue is tested on macOS and meant to work on Linux. Windows is untested.

## Build the package

Autocue is not on npm yet. In a copy of its repository, run:

```bash
pnpm install
pnpm run package
```

This writes `autocue-cli-0.1.0.tgz`.

## Add it to your project

In your own project, install that file, then the browser that Autocue drives:

```bash
npm install --save-dev /path/to/autocue-cli-0.1.0.tgz
npx playwright install chromium
```

The rest of these docs write `autocue` for short. In a project, that is `npx autocue`.

## Check it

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
