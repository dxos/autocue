---
title: Configuration
description: Every setting in autocue.config.
---

The config file tells Autocue about your app, and how you want its recordings to look. [Set it up for your app](../../guides/your-app/) explains the settings most projects need.

Autocue reads the nearest `autocue.config.ts`, `.mts`, `.mjs`, `.js` or `.json`, from the current directory up to the root of the repository. Use `--config` to name one directly.

Every setting is optional. If you pass a flag for the same thing, the flag wins. An unknown setting is an error.

Times are in milliseconds. `serve.cwd` and `browser.storageState` are relative to the config file.

## The app

| Setting         | Default                | What it does                                                                                                                         |
| --------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `url`           |                        | Where the app is served                                                                                                              |
| `serve.command` |                        | Started when `url` does not answer, and stopped afterwards                                                                           |
| `serve.cwd`     | the config's directory | Where the command runs                                                                                                               |
| `serve.timeout` | `120000`               | How long it may take to answer                                                                                                       |
| `ready`         |                        | A selector that is visible once the app is usable. Without it, ready means loaded and no longer changing, or 5 seconds after loading |
| `readyTimeout`  | `60000`                | How long to wait for ready                                                                                                           |
| `settle`        | `500`                  | Extra wait after ready, before the recording opens                                                                                   |

## The browser

| Setting                  | Default                        | What it does                                                      |
| ------------------------ | ------------------------------ | ----------------------------------------------------------------- |
| `viewport`               | `{ width: 1440, height: 900 }` | Size of the page. 1024 by 900 each for several people             |
| `scale`                  | `2`                            | Pixels in the video for each one in the page                      |
| `fps`                    | `25`                           | Frames a second in the recording. The trimmed video always has 25 |
| `theme`                  | `'light'`                      | Color scheme the app is asked for, or `'dark'`                    |
| `css`                    |                                | Styles added to the recorded page                                 |
| `browser.channel`        |                                | A Playwright channel, such as `'chrome'`                          |
| `browser.executablePath` |                                | Another Chromium to use                                           |
| `browser.args`           |                                | Extra arguments for it                                            |
| `browser.storageState`   |                                | A Playwright storage state file, to start signed in               |

## What the viewer sees

| Setting               | Default            | What it does                                                                                            |
| --------------------- | ------------------ | ------------------------------------------------------------------------------------------------------- |
| `captions`            |                    | `false` for none                                                                                        |
| `captions.position`   | `'bottom'`         | Or `'top'`, or `'middle'`                                                                               |
| `captions.background` | `0.6`              | How solid the box is, from 0 to 1                                                                       |
| `captions.colors`     | `'white-on-black'` | Or `'black-on-white'`. Titles use it too                                                                |
| `feed`                | off                | Corner for a running list of gestures: `'top-right'`, `'top-left'`, `'bottom-right'` or `'bottom-left'` |

## Timing

| Setting         | Default | What it does                                                                            |
| --------------- | ------- | --------------------------------------------------------------------------------------- |
| `cadence`       | `600`   | Least time between two gestures                                                         |
| `dwell`         | `350`   | Time the cursor takes to reach a target and rest there before it clicks                 |
| `actionTimeout` | `5000`  | How long a gesture waits for its target, and a Playwright call in a flow for its result |

## What is recorded with the demo

These facts show on the demo's page.

| Setting                                      | What it does                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `app.name`, `app.version`, `app.environment` | Shown on the demo's page                                                                 |
| `services`                                   | Names and addresses of what the app talks to, such as `{ api: 'https://…' }`             |
| `inspect`                                    | A function that gets `{ page }` when the recording stops, and returns more facts to show |

## Voice

These apply when you ask for a [voice-over](../../guides/voice-over/).

| Setting          | Default    | What it does                  |
| ---------------- | ---------- | ----------------------------- |
| `voice.provider` | `'system'` | Or `'heygen'`                 |
| `voice.name`     |            | A voice from `autocue voices` |
| `voice.speed`    | `1`        | How fast it speaks            |

## Upload

These say where `autocue upload` puts a [bundle](../../guides/sharing/#upload-it-to-your-own-bucket).

| Setting            | What it does                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `upload.endpoint`  | Address of the S3-compatible service                                                               |
| `upload.bucket`    | Name of the bucket                                                                                 |
| `upload.publicUrl` | Where the bucket's files are served                                                                |
| `upload.prefix`    | Folder for every demo                                                                              |
| `upload.region`    | Region to sign for. `auto` by default, which suits Cloudflare R2. Amazon S3 needs the bucket's own |

## Environment variables

| Variable                                                   | What it does                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `AUTOCUE_S3_ACCESS_KEY_ID`, `AUTOCUE_S3_SECRET_ACCESS_KEY` | Credentials for `upload`. `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` also work                |
| `AUTOCUE_VIEWER_URL`                                       | The site that `publish` links to, on your screen and in the post. `https://autocue.dev` by default |
| `FFMPEG_PATH`                                              | The ffmpeg to use                                                                                  |
| `HEYGEN_API_KEY`                                           | Key for HeyGen voices                                                                              |
