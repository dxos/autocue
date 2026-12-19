---
title: Publish your demo
description: Put your demo on autocue.dev, where people can watch it, like it and comment.
---

When you like the video, publish it. The demo gets its own page on autocue.dev, with its chapters and captions. It is also posted to [Bluesky](https://bsky.app) and listed on [Explore](/explore/), where people can like it and comment.

You publish from your own [Atmosphere account](https://atmosphereaccount.com). A Bluesky account is one. If you would rather not have one, [host the page yourself](../../guides/sharing/#host-it-yourself).

## 1. Ask your agent

> Publish the demo.

The agent shows you exactly what will become public: the page, its files and the words of the post. Nothing is published until you agree.

Everything you publish is public, and others can keep copies. If your project's code is public, that includes the script, and where and how the demo was recorded. If it is not, [those stay out](#if-your-code-is-private).

## 2. Sign in

The first time, the agent asks for your handle, such as `alice.bsky.social`. Your browser then opens your account's own page, where you enter your password and allow access.

Autocue never sees the password. It asks to add and delete demos, posts and their files. It cannot read anything private.

## 3. Send the link

The agent gives you two addresses, for the demo and its post:

```text
https://autocue.dev/demo/alice.bsky.social/plan-the-weekend/
https://bsky.app/profile/alice.bsky.social/post/3kxyz
```

The last part of the first one comes from the demo's title. The demo is on Explore within about a minute.

## Likes and comments

The likes and comments on a demo's page are those of its post. Anyone with an Atmosphere account can add one on the page or in an app such as Bluesky, and it shows in both places.

To limit who can comment, change who can reply to the post in your app. Replies that you hide there do not show on the page.

Autocue also follows Bluesky's moderators. It does not show a reply that they hide, and if they hide the post or take it down, the demo leaves Explore and its page stops opening.

## If your code is private

Autocue checks whether anyone can read your project's repository without signing in. If not, or if it has no repository, the page leaves out the script, the spec, the prompt to record the demo again, the commit, and where the demo was recorded. It still has the video, the chapters and the captions, and says when the demo was recorded and in which browser.

The page that `autocue pack` makes on your computer still has everything, for the people you share that with.

## Publish without a post

To send a demo only to people you choose, leave it unlisted:

> Publish the demo, but keep it unlisted.

It gets a page, with no post, no comments and no place on Explore. Anyone who has the address can open it. It is still public: the files are in your account, where others can find them.

## Publish it without an agent

Make the page, sign in once, then publish:

```bash
autocue pack
autocue login alice.bsky.social
autocue publish
```

`publish` shows what will become public and asks before it does anything. These flags change what it does:

- `--text "Plan your weekend in four clicks"` sets what the post says. By default, that is the demo's title and description. A post holds 300 characters, and the link uses some of them.
- `--name weekend` sets the last part of the address.
- `--unlisted` publishes only the page.
- `--yes` skips the question, for a script or an agent.

Some things to know about the post:

- Bluesky prepares a video after it is posted, so it can be missing for the first few seconds.
- Bluesky takes videos only from accounts with a confirmed email address, and it limits their size, their length and how many you post in a day.
- If the bundle has several demos, the post plays the first.

## Delete or replace it

A demo cannot be changed after it is published. Delete it, then publish again if you want to.

Ask the agent to delete the demo you published. Without an agent, pass the last part of its address, or the whole address:

```bash
autocue unpublish plan-the-weekend
```

This also deletes the post, so its likes and comments leave the page too. The page can stay up for a few minutes. The files on your computer stay. Copies that others made also stay.

To report a demo or a comment that should not be on autocue.dev, [open an issue](https://github.com/dxos/autocue/issues).

## Where it is kept

The demo is in your own account, in the format that [wisp.place](https://wisp.place) uses for websites. autocue.dev reads it from there, so it also works as a site at `https://sites.wisp.place/<handle>/<name>/`. **Open in** on the demo's page goes there, or to the post in the app you use.

A sign-in can last about two weeks. When it ends, sign in again. `autocue logout` ends it sooner. The file that holds it is `~/.config/autocue/account.json`, and only you can read it.
