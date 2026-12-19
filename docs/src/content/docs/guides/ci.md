---
title: Record in CI
description: Record a demo on each change, with GitHub Actions as the example.
---

You can record a demo on a build server, as a recording needs no screen. The demo then stays up to date with your app, and a reviewer can watch what a pull request does.

This GitHub Actions job records a flow on each pull request, and keeps the page with the run:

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

`if: always()` keeps the screenshots and logs when a step fails. If you do not want a voice, leave out `espeak-ng` and `--voice-over`.

The job does not start your app. Set [`serve`](../your-app/#start-the-app) in the config, and Autocue starts it.

## Catch a broken demo

`autocue record` exits with code 1 when a step fails, so this job also tells you when a change breaks the demo. It does not replace your tests, because it only checks what the steps wait for.

## Make it look the same everywhere

- Install the fonts your app uses. A server has few.
- If frames drop on a small machine, set `scale: 1` in the config to give it less to do.
