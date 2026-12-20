---
title: How it works
description: What happens between the script of a demo and the video you share.
---

Autocue plays a script in a real browser, records it, and cuts the recording down to a short video. You can run each of those parts on its own, so it helps to know where one ends and the next begins.

When you record your own screen, one slip means starting over. When the app changes, you record it all again. With Autocue, the demo is a file. You fix the line that is wrong, or run the same file against the new version of your app.

## The four parts

1. **The flow** is the script. It is a JavaScript or TypeScript file with a list of steps, and your agent usually writes it. Each step becomes a chapter of the video.
2. **The recording** is everything the browser showed while the flow ran, waits included.
3. **The video** is the recording with the pauses cut, and with chapters and captions.
4. **The page** plays the video, and shows what it was made from.

`autocue record` plays the flow, and makes the recording and the video in one go. `autocue pack` makes the page. The flow, the recording and the video together are one **take**. A take has its own folder, `.autocue` unless you name another.

The recording stays on disk when the video is made. To change the length, the captions or the voice, you make the video again from the same recording with `autocue trim`. You only record again when the app or the flow changes, and the last take is then kept in `previous`.

## Recording

Autocue opens Chromium through [Playwright](https://playwright.dev), and asks it for a picture each time the page changes. A page that stands still sends nothing, so a long wait costs little. When the recording stops, ffmpeg joins the pictures into a video, and each one lasts until the next one came.

You see a cursor in the video because Autocue draws one in the page. It draws the title card there too. Both are in a layer that your app's styles cannot reach. The layer sits above dialogs and lets clicks through, and it is still there after the page navigates.

## Trimming

To find the pauses, Autocue compares the pictures in the recording and marks where they change. Then it decides what to keep:

1. Everything that moves stays, at normal speed unless you sped it up.
2. A still stretch is cut short, but never so short that its caption cannot be read.
3. If a voice-over runs past the end of its chapter, the picture holds until the voice is done.

Chapters and captions move with the pictures they belong to. [Trim the pauses](../trimming/) covers the settings.

## Captions

Captions are never part of the recording. They are a separate track, so a viewer can turn them off, and you can restyle them without recording again. For places that cannot show a track, Autocue makes [a second copy with the captions drawn in](../captions/#draw-them-into-the-video).

## Sessions

A **session** is a browser that stays open between commands. Your agent uses one to try things in your app before it writes the flow. `autocue open` starts it in the background, and commands such as `autocue do click` send it one gesture at a time.

Only programs on your own computer can reach a session, and they need a token that `autocue open` saves in the take's folder. [Drive a session from the shell](../sessions/) shows how to use one yourself.

## The page

`autocue pack` puts the video, the captions and everything the page shows into one folder. The page loads nothing from any other site, so it works offline and straight from your disk. [The demo page](../sharing/) says what is on it and where you can put it.
