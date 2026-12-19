---
title: Publish your demo
description: Give your demo a public address to send to anyone.
---

When you like the video, give it an address that anyone can open. The page at that address plays the demo, with its chapters, script and captions.

You publish from your own [Atmosphere account](https://atmosphereaccount.com). If you would rather not have one, [host the page yourself](../../guides/sharing/#host-it-yourself).

## 1. Ask your agent

> Publish the demo.

The agent checks with you first, because everything you publish is public. That includes the script, and where and how the demo was recorded. Others can keep copies.

## 2. Sign in

The first time, the agent asks for your handle, such as `alice.bsky.social`. Your browser then opens your account's own page, where you enter your password and allow access.

Autocue never sees the password. It asks to add, change and delete `place.wisp.fs` records and their files, and it cannot post or read anything private.

## 3. Send the link

The agent gives you the address:

```text
https://demo.autocue.dev/alice.bsky.social/plan-the-weekend/
```

The last part comes from the demo's title.

## Publish it without an agent

Make the page, sign in once, then publish:

```bash
autocue pack
autocue login alice.bsky.social
autocue publish
```

`publish` prints the address. Pass `--name` to choose its last part.

## Publish a new version

Record the demo again, then ask the agent to replace the one you published. The address stays the same. Without an agent, that is `autocue publish --replace`. Autocue does not overwrite a demo unless you ask.

## Take it down

Ask the agent to delete the demo you published. Without an agent, pass the last part of its address, or the whole address:

```bash
autocue unpublish plan-the-weekend
```

Its page stops working within a minute. The files on your computer stay, so you can publish it again. Copies that others made also stay.

If you signed in before autocue could delete demos, it asks you to run `autocue login` again.

To report a demo that should not be on demo.autocue.dev, [open an issue](https://github.com/dxos/autocue/issues).

## Where it is kept

The demo is in your own account, in the format that [wisp.place](https://wisp.place) uses for websites. demo.autocue.dev reads it from there, so it also works as a site at `https://sites.wisp.place/<handle>/<name>`.

A sign-in can last about two weeks. When it ends, sign in again. `autocue logout` ends it sooner. The file that holds it is `~/.config/autocue/account.json`, and only you can read it.
