---
title: How it works
description: What happens between a flow and a video.
---

## Recording

Autocue opens Chromium through [Playwright](https://playwright.dev), and asks it for a picture each time the page changes. It keeps the time of each one. A page that stands still sends nothing, so a long wait costs little.

The cursor and title are drawn in the page, in a shadow root that your styles cannot reach. It sits in the browser's top layer, above dialogs, and lets clicks through. Autocue adds it to each page before your own scripts run, so it survives navigation.

When the recording stops, ffmpeg puts the pictures into a video, each lasting until the next one came. Autocue writes the timeline beside it.

## Sessions

`autocue open` leaves a process running with the browser in it. It listens on a random port, on your own computer only. The other commands find the port and a token in `session.json`, and send their request. `autocue record` does the same work in one process, without the port.

## Trimming

Autocue reads the video as small grey pictures and compares them, to tell motion from stillness. From that it plans which frames to keep:

1. Keep all that moves, except in stretches you sped up.
2. Cut still stretches to the limit, but leave each caption long enough to read.
3. If a voice-over runs past its chapter, hold a frame until it ends.

Each chapter and caption is then moved to where its frame landed. ffmpeg encodes the result once, from the recording.

Captions are never in the recording. Autocue writes them as WebVTT, and puts the same track in the MP4. With `--burn-captions`, Chromium draws each one as a picture, and ffmpeg lays them over a copy.

## The page

`pack` copies the files and puts their description into one HTML file, which has its own styles and script inside. It is built with React and [DXOS React UI](https://www.npmjs.com/package/@dxos/react-ui), but your project does not install either. It loads nothing from any other site, so it works offline and from a disk.

## The code

The CLI is written in TypeScript with [Effect](https://effect.website) 4. Commands are defined with `effect/cli`. Anything that must be cleaned up, such as the browser, your dev server or a temporary file, belongs to a scope, so it is released when a command ends, fails or is interrupted.
