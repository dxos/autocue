---
title: Drive a session from the shell
description: Keep a session open and make one gesture at a time from the shell.
---

A session is a browser that stays open and records while you send it gestures. Use one to find your way around before you write a flow, or for a video you will make only once.

```bash
autocue open http://localhost:3000
autocue do caption value="Add a task"
autocue do type selector="[name=title]" value="Book the train"
autocue do press key=Enter
autocue stop
autocue trim
```

`open` returns at once, and the browser carries on in the background. `stop` ends the session and writes the recording. `trim` makes the video.

## Gestures from the shell

`autocue do` takes the same [gestures](../../reference/gestures/) as a flow, with the same inputs, as `key=value`:

```bash
autocue do click text=Save
autocue do scroll by=600
autocue do drag from="#card-1" to="#done"
```

A value is read as a number, a boolean or JSON where the gesture wants one, and as text everywhere else. You can also pass the whole input as JSON:

```bash
autocue do click '{"text": "Save", "exact": true}'
```

Each gesture prints its result as JSON, and fails with a message when it cannot find its target.

## Look at the page

You do not need to see the window to know what is on it:

```bash
autocue do screenshot name=look.png
autocue do text selector=main
autocue do count selector=li
```

None of these shows in the video. To watch it live, open the session with `--headed`.

## Mix gestures and flows

`autocue run demo.flow.mjs` plays a flow in the open session. `--from` and `--until` play part of one. `autocue status` says what is happening, and `autocue abort` stops a flow without ending the session.

## Several sessions

A session belongs to its output directory, `.autocue` unless you pass `--out`. For two at once, give each its own:

```bash
autocue --out takes/a open http://localhost:3000
autocue --out takes/b open http://localhost:4000
```

A session ends by itself when nothing has happened for five minutes, and keeps what it recorded.
