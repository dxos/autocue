---
title: Files
description: What Autocue writes, and what each file holds.
---

## The output directory

Each recording and what is made from it goes in one folder, `.autocue` unless you pass `--out`. Keep it out of git.

| File                                  | Written by       | What it holds                                                   |
| ------------------------------------- | ---------------- | --------------------------------------------------------------- |
| `session.webm`                        | `record`, `stop` | The recording, untrimmed                                        |
| `timeline.json`                       | `record`, `stop` | When each chapter and caption started, and what was recorded    |
| `demo.mp4`, `demo.webm`               | `record`, `trim` | The trimmed video                                               |
| `demo.json`                           | `record`, `trim` | Its length, size and chapters                                   |
| `captions.vtt`                        | `record`, `trim` | The captions. The voice's words, where it speaks                |
| `demo-captioned.mp4`                  | `record`, `trim` | A copy with the captions drawn in, from `--burn-captions`       |
| `poster.jpg`                          | `record`, `trim` | A still, for a page to show before it plays                     |
| `steps/`                              | `record`, `run`  | A screenshot of each step                                       |
| `bundle/`                             | `pack`           | The page                                                        |
| `app.log`, `serve.log`, `session.log` |                  | What the page, your dev server and the session printed          |
| `session.json`                        | `open`           | The address and token of the open session. Only you can read it |

In a demo with several people, there is also a recording of each, such as `alice.webm`.

`record` and `open` start a new take, and move the last one out of the way. A take with a video goes to `previous/`. A recording that was never trimmed, such as one that failed, goes to `untrimmed/`, so it never replaces a video. Each folder holds one take. To keep more, use another `--out`.

## demo.json

`demo.json` describes the trimmed video, for a program or a page of your own:

```json
{
  "version": 1,
  "videos": [{ "format": "mp4", "file": "demo.mp4" }],
  "poster": "poster.jpg",
  "captions": {
    "file": "captions.vtt",
    "position": "bottom",
    "background": 0.6,
    "colors": "white-on-black",
    "cues": [{ "start": 0, "end": 5.2, "text": "Add a task", "subtitle": "Type it and press Enter" }]
  },
  "chapters": [
    { "ms": 0, "title": "Add a task" },
    { "ms": 6600, "title": "Finish a task" }
  ],
  "seconds": 11.76,
  "width": 2880,
  "height": 1800
}
```

With `--burn-captions`, `captions.burned` names the copy. With a voice-over, `voice` is `true`.

## A bundle

A bundle is the folder that `autocue pack` makes. [The demo page](../../guides/sharing/) explains how to use it. This one has a single demo:

```text
bundle/
  index.html         The page, with nothing loaded from elsewhere
  autocue.json       The same data, for programs
  plan-your-day/
    demo.mp4
    poster.jpg
    captions.vtt
    plan.flow.ts
```

`autocue.json` has `"format": "autocue@2"`, a title, and a list of demos. Each has its videos, chapters, script, spec, prompt, and how it was recorded. Paths are relative to the bundle.
