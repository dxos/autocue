---
title: Trim the pauses
description: How Autocue shortens a recording, and how to get the length you want.
---

Trimming cuts the parts of a recording where nothing happens. Pages load and scripts wait, so a minute of recording may have ten seconds worth watching.

`autocue record` trims for you. To trim the same recording again with other settings, use:

```bash
autocue trim
```

It writes `demo.mp4` and leaves the recording as it was.

## What it keeps

- If the page is changing, the picture stays, at normal speed.
- If the page is still, the pause is cut to 1.5 seconds, or to as long as it takes to read the caption.
- If a step ends sooner than its caption can be read, its last picture holds.

To allow shorter or longer pauses everywhere, set the limit in seconds:

```bash
autocue trim --max-static 0.8
```

To hold one step's result for longer, set that step's [`pace`](../../reference/flow/) in the flow.

## Aim for a length

`--duration` takes the most seconds you want, or a range:

```bash
autocue trim --duration 60
autocue trim --duration 45-60
```

Autocue gets there by making the pauses shorter or longer. It never speeds up what moves. A demo with a lot of motion may stay longer than you asked, and one with few pauses may stay shorter. Autocue tells you when that happens.

To see how long each chapter is without making a video, use:

```bash
autocue trim --report
```

## Speed something up

An import or a build can take a minute and has to be seen. Speed up that part in the flow, and a badge tells the viewer:

```js
await demo.speed({ factor: 8 });
await demo.waitFor({ text: 'Import finished', timeout: 120_000 });
await demo.speed({ factor: 1 });
```

A factor of `1` goes back to normal.

## Choose the files

`--webm` writes a WebM beside the MP4. `--width 1280` makes the video smaller, and so its file.

By default, a recording has two pixels for each one in the page, so that text stays sharp. To change that, set `scale` in the [config](../../reference/config/).
