---
title: Captions
description: Where captions come from, how to style them, and how to draw them into the video.
---

Each step's `caption` shows while the step runs, with its `subtitle` under it. Without a `caption`, the step's name shows. When you drive the app yourself, start one with `autocue do caption value="Add a task"`.

Captions are a track beside the video, not part of the picture. They are on by default, and anyone watching can turn them off:

- On the page from `autocue pack`, with the button under the video or the `C` key.
- In `demo.mp4`, with the captions menu of a video player such as QuickTime or VLC.
- On your own page, with a `<track>` that loads `captions.vtt`:

```html
<video src="demo.mp4" controls>
  <track src="captions.vtt" kind="captions" srclang="en" label="English" default />
</video>
```

With a [voice-over](../voice-over/), the captions show what the voice says while it speaks.

## Draw them into the video

Chats, pull requests and many social sites show a video without its track. Ask for a copy with the captions drawn in:

```bash
autocue trim --burn-captions
```

This writes `demo-captioned.mp4` beside `demo.mp4`. `pack` offers both for download. The page always plays the one without, so nobody sees captions twice.

## Change how they look

```ts
export default defineConfig({
  captions: {
    position: 'top',
    colors: 'black-on-white',
    background: 0.8,
  },
});
```

The page and the copy with captions drawn in both follow this. A video player uses its own style. Trim again to see a change; there is no need to record again.

For no captions at all, set `captions: false`.
