---
title: Troubleshooting
description: What to do when a recording does not work.
---

Start with `autocue doctor`. Then look in the output directory, `.autocue`:

- `steps/` has a screenshot of each step, and of the moment one failed.
- `app.log` has what the page wrote to its console.
- `serve.log` has what your dev server printed.
- `session.log` has errors from a session in the background.

## The app was never ready

Autocue waits 60 seconds for it. Check that `ready` matches an element you can see. An element with no size, such as an empty list, does not count as visible. If you have not set `ready`, set it: a page that never stops changing, such as one with a ticking clock, needs it.

For an app that is slow to start, raise `readyTimeout`, or `serve.timeout` for the server.

## It cannot find the target

A gesture waits 5 seconds for its target. Look at the failed step's screenshot first.

- `text` takes the first element that contains it, in any case, even inside a word. `text: 'One'` also matches a "Done" button. Add `exact: true`, or use a selector.
- Text inside an `<iframe>` is not found from outside it. Use `page.frameLocator()`.
- Wait for the page to settle first, with `waitFor`.

## A session is already open

Run `autocue stop`, or use another `--out`. After a crash, Autocue sees that the old session is gone and opens a new one.

## The demo starts signed out

Each recording starts with an empty profile. See [Sign in](../../start/your-app/#sign-in).

## The video is too long or too fast

`autocue trim --report` shows how long each chapter is. See [Trim the pauses](../trimming/). A spinner or an animated background counts as motion. Hide it with `css`.

## The captions are missing where I posted the video

Captions are a track, and some sites ignore it. Upload `captions.vtt` there too, or post the copy that `--burn-captions` writes. See [Captions](../captions/).

## The colours look wrong

The app is asked for light mode by default. Use `--theme dark`, or set `theme` in the config. An app that keeps its own theme setting needs that set in a setup step.
