---
title: Troubleshooting
description: What to do when a recording does not work.
---

Run `autocue doctor` first. It checks ffmpeg, the browser, your config and whether your app answers.

If a recording failed, look in the output directory, `.autocue`:

- `steps/` has a screenshot of each step, and of the moment one failed.
- `app.log` has what the page wrote to its console.
- `serve.log` has what your dev server printed.
- `session.log` has errors from a session in the background.

## The app was never ready

Autocue waits 60 seconds for your app. If you have set `ready`, check that it names an element you can see. An element with no size, such as an empty list, does not count.

If you have not set it, the page itself did not finish loading in that time. Look in `app.log` and `serve.log` for the reason.

If your app is only slow, raise `readyTimeout`, or `serve.timeout` for the server.

## The demo starts before the app is ready

Without `ready`, Autocue starts when the page has loaded and gone still. An app that loads data after that needs [`ready`](../your-app/#know-when-it-is-ready).

## It cannot find the target

A gesture waits 5 seconds for the element it acts on. Look at the failed step's screenshot to see what was there instead.

- If it clicked the wrong thing, the text matched too much. `text` takes the first element that contains it, in any case, even inside a word, so `text: 'One'` also matches a "Done" button. Add `exact: true`, or use a selector.
- If the element is in an `<iframe>`, reach it with `page.frameLocator()`. Gestures do not look inside one.
- If the page was still loading, wait for it first with `waitFor`.

## The last video is gone

A new recording moves the last video to `previous/` in the output directory. It stays there until a newer video takes its place, so a recording that fails never costs you one.

A recording that you never trimmed moves to `untrimmed/` instead. Make its video with `autocue trim --out .autocue/untrimmed`.

## A session is already open

Run `autocue stop`, or pass another `--out`. After a crash you don't have to do anything. Autocue sees that the old session is gone and opens a new one.

## The demo starts signed out

Each recording starts with an empty browser by default. [Sign in](../your-app/#sign-in) shows three ways around that.

## The video is too long or too fast

`autocue trim --report` shows how long each chapter is. [Trim the pauses](../trimming/) says what you can change.

A spinner or an animated background counts as motion, so Autocue keeps it. Hide it with `css` in the config.

## The captions are missing where I posted the video

Some sites play a video without its caption track. Upload `captions.vtt` there too, or post the copy that [`--burn-captions`](../captions/#draw-them-into-the-video) writes.

## An animation is missing

Autocue asks your app for reduced motion while it records. If the animation is what you want to show, have your app keep it on for the demo.

## The colors look wrong

Autocue asks your app for light mode by default. Use `--theme dark`, or set `theme` in the config. If your app has a theme setting of its own, change it in a setup step.
