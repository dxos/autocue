---
title: Drive a session from the shell
description: Keep a browser open, and make one gesture at a time.
---

A session is a browser that stays open and records while you send it commands. Agents use one to try things before they write a flow. You can do the same, or make a video that you will only need once.

This makes a short video with no flow at all:

```bash
autocue open http://localhost:3000
autocue do caption value="Add a task"
autocue do type selector="[name=title]" value="Book the train"
autocue do press key=Enter
autocue stop
autocue trim
```

`open` returns once your app is ready, and the browser carries on in the background. `stop` ends the session and writes the recording, and `trim` makes the video from it.

If you send nothing for 30 minutes, the session ends by itself and keeps what it recorded. After five minutes it already stops recording new pictures, until your next command.

## Make a gesture

`autocue do` takes the same [gestures](../../reference/gestures/) as a flow, with the same inputs, written as `key=value`:

```bash
autocue do click text=Save
autocue do scroll by=600
autocue do drag from="#card-1" to="#done"
```

Autocue reads a value as a number, a boolean or JSON where the gesture wants one, and as text everywhere else. To be exact about it, pass the whole input as JSON:

```bash
autocue do click '{"text": "Save", "exact": true}'
```

Each gesture prints its result as JSON. If it cannot find its target, it fails and says so.

## Look at the page

The browser has no window by default, so ask it what is on the page:

```bash
autocue do screenshot name=look.png
autocue do text selector=main
autocue do count selector=li
```

None of these shows in the video. To watch the browser as it works, open the session with `--headed`.

## Run a flow in it

`autocue run demo.flow.mjs` plays a flow in the open session, from the page it is on. Use `--from` and `--until` to play part of one. While it plays, `autocue status` says what is happening, and `autocue abort` stops the flow and leaves the session open.

## Have several open

A session belongs to its output directory, which is `.autocue` by default. To have two at once, give each its own:

```bash
autocue --out takes/a open http://localhost:3000
autocue --out takes/b open http://localhost:4000
```
