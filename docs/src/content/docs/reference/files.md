---
title: Files
description: What Autocue writes, and what each file holds.
---

## The output directory

Autocue writes to `.autocue`, or to `--out`. Keep it out of git.

| File                                  | Written by       | What it holds                                                   |
| ------------------------------------- | ---------------- | --------------------------------------------------------------- |
| `session.webm`                        | `record`, `stop` | The recording, untrimmed                                        |
| `timeline.json`                       | `record`, `stop` | When each chapter and caption started, and what was recorded    |
| `demo.mp4`, `demo.webm`               | `record`, `trim` | The trimmed video                                               |
| `demo.json`                           | `record`, `trim` | Its length, size and chapters                                   |
| `captions.vtt`                        | `record`, `trim` | Captions, or the voice-over in writing                          |
| `poster.jpg`                          | `record`, `trim` | A still, for a page to show before it plays                     |
| `steps/`                              | `record`, `run`  | A screenshot of each step                                       |
| `bundle/`                             | `pack`           | The page                                                        |
| `app.log`, `serve.log`, `session.log` |                  | What the page, your dev server and the session printed          |
| `session.json`                        | `open`           | The address and token of the open session. Only you can read it |

With several people there is also a recording of each, such as `alice.webm`.

A new recording replaces the last one in the same directory. To keep both, use another `--out`.

## demo.json

```json
{
  "version": 1,
  "videos": [{ "format": "mp4", "file": "demo.mp4" }],
  "poster": "poster.jpg",
  "captions": "captions.vtt",
  "chapters": [
    { "ms": 0, "title": "Add a task" },
    { "ms": 6600, "title": "Finish a task" }
  ],
  "seconds": 11.76,
  "width": 2880,
  "height": 1800,
  "voice": true
}
```

## A bundle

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
