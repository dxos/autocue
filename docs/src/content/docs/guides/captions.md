---
title: Captions
description: Where captions come from, how to change them, and how to draw them into the video.
---

A caption is the text over the video that says what is happening. Each step of a flow has one, and it shows while the step runs. It is the step's `caption`, with its `subtitle` in smaller text below. A step without a `caption` shows its name.

## Turn them on and off

Captions are a track beside the video, like the subtitles of a film. They are on by default, and anyone watching can turn them off:

- On the demo's page, use the button under the video or the `C` key.
- In a video player such as QuickTime or VLC, use its captions menu.
- On a page of your own, load `captions.vtt` in a `<track>`:

```html
<video src="demo.mp4" controls>
  <track src="captions.vtt" kind="captions" srclang="en" label="English" default />
</video>
```

With a [voice-over](../voice-over/), a step that is spoken shows the spoken words in place of its caption and subtitle.

## Draw them into the video

Chats, pull requests and many social sites play a video without its track, so the captions are lost. For those, make a copy with the captions drawn into the picture:

```bash
autocue trim --burn-captions
```

The copy is `demo-captioned.mp4`, beside `demo.mp4`. The demo's page offers both for download, and always plays the one without.

## Change how they look

Set `captions` in the config. This puts them at the top, in black on a light box:

```ts
export default defineConfig({
  captions: {
    position: 'top',
    colors: 'black-on-white',
    background: 0.8,
  },
});
```

`background` is how solid the box is, from 0 to 1.

Run `autocue trim` to see a change to the captions, then `autocue pack` to update the page. The page and the copy with drawn-in captions both follow these settings. A video player uses its own style.

Title cards use `colors` too. They are part of the recording, so record again to change those.

For no captions at all, set `captions: false`.
