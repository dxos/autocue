---
title: Record your own screen
description: Let Autocue drive the app while you record and talk.
---

Autocue can drive your app in a window while you record the screen yourself. Use this when you want your own voice in the video, or a screen recorder you already like.

```bash
autocue open --manual
autocue run demo.flow.mjs
```

The first command opens your app in a browser window. The second plays the setup steps, then waits behind a play button in that window.

1. Start your screen recorder.
2. Press play. Autocue counts down from three, then starts the first step.
3. Talk while it drives.
4. Stop your recorder, and close the window.

Autocue records nothing itself here, and shows no captions. The cursor moves more slowly than usual, so that you can keep up. The `css` from your config does not apply, so close a cookie banner yourself.

The window keeps its browser profile, so you sign in only once.

To play one step at a time, start with the number of the step to stop after:

```bash
autocue run demo.flow.mjs --until 1
```

Then use `autocue run --until 2`, and so on.
