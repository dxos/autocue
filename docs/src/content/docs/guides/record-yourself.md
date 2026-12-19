---
title: Record your own screen
description: Let Autocue drive while you record and talk.
---

Autocue can also drive a window that you record yourself, with the screen recorder you like and your own voice.

```bash
autocue open --manual
autocue run demo.flow.mjs
```

A browser window opens. `run` gets the app ready, then waits behind a play button in the window:

1. Start your screen recorder.
2. Press play. Autocue counts down from three, then starts the first step.
3. Talk while it drives.
4. Stop your recorder, and close the window.

In this mode Autocue records nothing and shows no captions. The cursor moves more slowly, so that you can keep up.

The window keeps its profile between runs, so you sign in only once. To play one step at a time, use `autocue run --until 1`, then `autocue run` with the next `--until`.
