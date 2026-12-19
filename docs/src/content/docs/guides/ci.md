---
title: Record in CI
description: Record demos on each change, with GitHub Actions as the example.
---

A recording needs no screen, so it runs on a build server. This GitHub Actions job records a flow and keeps the page with the run:

```yaml
name: Demo
on: pull_request

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 24
      - run: sudo apt-get update && sudo apt-get install -y ffmpeg espeak-ng
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx autocue record demo.flow.mjs --voice-over
      - run: npx autocue pack
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: demo
          path: .autocue
          include-hidden-files: true
```

`npm ci` must be able to find Autocue. While it is not on npm, commit the package file to your repository or host it somewhere the job can reach.

Set `serve` in the config, so that Autocue starts your app. `if: always()` keeps the screenshots and logs when a step fails.

Leave out `espeak-ng` and `--voice-over` if you do not want a voice.

## Catch a broken demo

`autocue record` exits with code 1 when a step fails, so a job like this one also tells you when a change breaks the demo. It is not a replacement for tests: it checks only what the steps wait for.

## Make it look the same everywhere

- Install the fonts your app uses. A server has few.
- A small machine may drop frames. Set `scale: 1` in the config to give it less to do.
