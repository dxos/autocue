---
title: Add a voice-over
description: Have each step spoken aloud, by your computer or by HeyGen.
---

```bash
autocue record demo.flow.mjs --voice-over
```

Each step's `narration` is spoken as its chapter starts. Without one, the step's name is spoken. When the words take longer than the step, the video holds still until they end, so nothing is cut off. Where the voice speaks, the [captions](../captions/) show its words.

To hear a change without recording again, run `autocue trim --voice-over` on the same take.

## Your computer's voice

This is the default. It uses `say` on macOS, and `espeak-ng` on Linux (`sudo apt install espeak-ng`). It works offline. Before you publish a video, check that your system's terms allow its voice to be used that way.

```bash
autocue voices
autocue trim --voice-over --voice Samantha --voice-speed 1.1
```

## A HeyGen voice

[HeyGen](https://www.heygen.com) sounds closer to a person. Set `HEYGEN_API_KEY`, then choose a voice:

```bash
autocue voices --provider heygen
autocue trim --voice-over --provider heygen --voice "Voice name"
```

This sends your narration to HeyGen, and uses credits on your account. Nothing else is sent.

## Keep the choice

Set it in the config, so that every demo sounds the same:

```ts
voice: { provider: 'system', name: 'Samantha', speed: 1.1 },
```

## Write for the ear

- Say what the viewer gains, not what the cursor does. They can see the cursor.
- Keep to one or two short sentences for each step.
- Use `narration: false` for a step that should speak for itself.
