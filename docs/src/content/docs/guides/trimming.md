---
title: Trim the pauses
description: How Autocue shortens a recording, and how to aim for a length.
---

Apps load and scripts wait, so a raw recording has long stretches where nothing happens. `autocue record` trims them for you. After a session, run it yourself:

```bash
autocue trim
```

It writes `demo.mp4`, with chapters, and leaves the recording as it was. You can trim the same take again with other settings.

## What it keeps

Autocue looks for the frames in which the page changes. Those are kept at normal speed. A still stretch is cut down to 1.5 seconds, or as long as it takes to read the caption on screen. A step that ends sooner than that holds its last frame, so a caption never flashes past. To hold a result for longer, set the step's [`pace`](../../reference/flow/).

```bash
autocue trim --max-static 0.8
```

## Aim for a length

```bash
autocue trim --duration 60
autocue trim --duration 45-60
```

The first asks for at most a minute, and the second for a range. Autocue reaches it only by changing how long still stretches last. Motion is never sped up behind your back, so a demo with too much motion stays longer, and one with few pauses may stay shorter. Autocue says so.

To see where the time goes, without writing a video:

```bash
autocue trim --report
```

## Speed something up

For a long import or a build, speed it up yourself. A badge tells the viewer:

```js
await demo.speed({ factor: 8 });
await demo.waitFor({ text: 'Import finished', timeout: 120_000 });
await demo.speed({ factor: 1 });
```

## Choose the files

`--webm` writes a WebM beside the MP4. `--width 1280` scales the video down, for a smaller file. By default a recording has two pixels for each one in the page, so that text stays sharp. Change that with `scale` in the [config](../../reference/config/).
