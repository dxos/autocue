---
title: Add a voice-over
description: Have each step spoken aloud, by your computer or by HeyGen.
---

A voice-over speaks each step of the demo as its chapter starts. Add one when you record:

```bash
autocue record demo.flow.mjs --voice-over
```

The voice reads the step's `narration`, or its name if it has none. When the words take longer than the step, the picture holds until the voice is done, so nothing is cut off. The [captions](../captions/) show the spoken words in place of the step's own.

To add or change the voice later, make the video again from the same recording:

```bash
autocue trim --voice-over
```

If you change a step's `narration`, record again. The words are saved with the recording.

## Use your computer's voice

This is the default, and it works offline. It uses `say` on macOS and `espeak-ng` on Linux, which you install with `sudo apt install espeak-ng`.

List the voices you have, then pick one:

```bash
autocue voices
autocue trim --voice-over --voice Samantha --voice-speed 1.1
```

Before you publish a video, check that your system's terms let you use its voice that way.

## Use a HeyGen voice

[HeyGen](https://www.heygen.com) is an online service whose voices sound closer to a person. Set `HEYGEN_API_KEY`, then choose a voice:

```bash
autocue voices --provider heygen
autocue trim --voice-over --provider heygen --voice "Voice name"
```

This sends your narration to HeyGen and uses credits on your account. Nothing else is sent, and the video stays on your computer.

## Keep the choice

To make every demo sound the same, set the voice in the config:

```ts
voice: { provider: 'system', name: 'Samantha', speed: 1.1 },
```

You still pass `--voice-over` to have the demo spoken. Voices differ between systems, so a name from your Mac does not work on a Linux build server.

## Write for the ear

- Say what the viewer gains. They can already see what the cursor does.
- Keep to one or two short sentences for each step.
- Set `narration: false` on a step that needs no words.
