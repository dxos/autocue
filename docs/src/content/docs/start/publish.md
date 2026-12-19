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

Autocue never sees the password. It asks to add, change and delete `place.wisp.fs` records and their files. It cannot read anything private, and it cannot post to Bluesky unless you [ask for that](#post-it-to-bluesky).

## 3. Send the link

The agent gives you the address:

```text
https://demo.autocue.dev/alice.bsky.social/plan-the-weekend/
```

The last part comes from the demo's title.

## Post it to Bluesky

If your account is on Bluesky, the agent can post the demo there as it publishes it:

> Publish the demo, and post it to Bluesky.

The post plays the video itself, with its captions, and links to the demo's page. It says the demo's title and description, unless you give the agent other words. The agent shows you the words first.

Posting needs its own permission, so you sign in once more the first time. Without an agent:

```bash
autocue login alice.bsky.social --bluesky
autocue publish --bluesky --text "Plan your weekend in four clicks"
```

`--text` is optional. A post holds 300 characters, and the link uses some of them.

Some things to know:

- Bluesky prepares a video after it is posted, so it can be missing from the post for the first few seconds.
- Bluesky takes videos only from accounts with a confirmed email address, and it limits their size, their length and how many you post in a day.
- If the bundle has several demos, the post plays the first.
- Deleting the demo does not delete the post. Delete that on Bluesky.

## Publish it without an agent

Make the page, sign in once, then publish:

```bash
autocue pack
autocue login alice.bsky.social
autocue publish
```

`publish` prints the address. Pass `--name` to choose its last part.

## Publish a new version

Record the demo again, then ask the agent to replace the one you published. The address stays the same. Without an agent, that is `autocue publish --replace`. With `--bluesky`, it makes a new post. Autocue does not overwrite a demo unless you ask.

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
