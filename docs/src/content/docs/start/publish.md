---
title: Publish your demo
description: Put your demo on autocue.dev, where people can watch it, like it and comment.
---

Publishing gives your demo a page of its own on autocue.dev, with its chapters and captions. It also posts the video to [Bluesky](https://bsky.app) and lists the demo on [Explore](/explore/), where people can like it and comment.

Publishing is optional. Without it, the video and its page stay [on your computer](../../guides/sharing/#keep-it-on-your-computer), and you can watch them there offline.

You publish from your own [Atmosphere account](https://atmosphereaccount.com). If you have a Bluesky account, you already have one. If you would rather not, [host the page yourself](../../guides/sharing/#host-it-yourself).

## 1. Ask your agent

```text wrap title="Ask your agent"
Publish the demo.
```

The agent shows you what will become public: the page, its files and the words of the post. Nothing is published until you agree.

:::caution[Everything you publish is public]
Others can keep copies, even after you delete it. If your project's code is public, the page also has the script, and where and how the demo was recorded. If it is not, [those stay out](#if-your-code-is-private).
:::

## 2. Sign in

The first time, the agent asks for your handle, such as `alice.bsky.social`. Your browser then opens your account's own page. Enter your password there, and allow access.

Autocue never sees the password. It asks to add and delete demos, posts and their files, and it cannot read anything private.

## 3. Send the link

The agent gives you two addresses, one for the demo and one for its post:

```text
https://autocue.dev/demo/alice.bsky.social/plan-the-weekend/
https://bsky.app/profile/alice.bsky.social/post/3kxyz
```

The last part of the demo's address comes from its title. The demo is on Explore within about a minute, where people can search for it by its title or your handle.

## Likes and comments

The likes and comments on a demo's page are those of its post. Anyone with an Atmosphere account can add one, on the page or in an app such as Bluesky, and it shows in both places.

You decide who can comment by changing who can reply to the post in your app. Replies that you hide there do not show on the page.

Autocue also follows the warnings that Bluesky's moderators, or an author, put on a post or an account:

- If a reply has one that hides it, such as spam or nudity, it does not show on the page.
- If your post has one, the demo leaves Explore and its page stops opening.

## If your code is private

Autocue only publishes code that anyone can already read. Before it publishes, it checks two things:

- Anyone can read your project's repository without signing in.
- The script is in a commit that you pushed, just as it was recorded.

If either is not so, the page leaves out everything that comes from your code:

- the script and the spec
- the prompt to record the demo again
- the commit, and where the demo was recorded

The page still has the title, the description, the video, the chapters and the captions. It also says when the demo was recorded, with which browser and system, and the `app.name` and `app.version` from your config.

This changes only what you publish. The page that `autocue pack` makes on your computer still has everything, for the people you share that with.

## Publish without a post

To send a demo only to people you choose, leave it unlisted:

```text wrap title="Ask your agent"
Publish the demo, but keep it unlisted.
```

It gets a page, with no post, no comments and no place on Explore. Anyone who has the address can open it. It is still public, because the files are in your account, where others can find them.

## Publish it without an agent

Make the page, sign in once, then publish:

```bash
autocue pack
autocue login alice.bsky.social
autocue publish
```

`publish` shows what will become public, and asks before it does anything. These flags change what it does:

- `--text "Plan your weekend in four clicks"` sets what the post says. By default, that is the demo's title and description. A post holds 300 characters, and the link uses some of them.
- `--name weekend` sets the last part of the address.
- `--unlisted` publishes only the page.
- `--yes` skips the question, for a script or an agent.

Bluesky has some rules of its own for videos:

- It prepares a video after it is posted, so the video can be missing for the first few seconds.
- It takes videos only from accounts with a confirmed email address. It also limits their size, their length and how many you post in a day.

If the page has several demos, the post plays the first.

## Delete or replace it

You cannot change a demo after you publish it. To replace it, delete it and publish again.

Ask the agent to delete the demo:

```text wrap title="Ask your agent"
Delete the demo [plan-the-weekend] from autocue.dev.
```

Without an agent, pass the last part of its address, or the whole address:

```bash
autocue unpublish plan-the-weekend
```

Either way, you see what will be deleted, and nothing is until you agree. `--yes` skips the question.

This also deletes the post, and its likes and comments leave the page with it. You cannot get them back. The page can stay up for a few minutes, and an older demo can stay on Explore for up to an hour.

Deleting only the post, in an app such as Bluesky, does not take the page down. Use `unpublish` for that. The files on your computer stay, and so do copies that others made.

To report a demo or a comment that should not be on autocue.dev, [open an issue](https://github.com/dxos/autocue/issues).

## Where your demo is kept

The demo is in your own account, and autocue.dev reads it from there. It is stored in the format that [wisp.place](https://wisp.place) uses for websites, so it also opens at `https://sites.wisp.place/<handle>/<name>/`. Use **Open in** on the demo's page to go there, or to the post in the app you use.

A sign-in can last about two weeks. When it ends, sign in again. To end it sooner, run `autocue logout`. Autocue keeps it in `~/.config/autocue/account.json`, which only you can read.
