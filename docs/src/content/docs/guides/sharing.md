---
title: Share a demo
description: Make a page from a demo, then publish it, host it anywhere, or upload it to a bucket.
---

```bash
autocue pack
autocue preview
```

`pack` makes a folder of static files, called a bundle. Its `index.html` plays the video, with its chapters beside it. Open it from your disk, put it on any static host, or send it as a zip.

## Publish it

`publish` gives a bundle a public address at demos.autocue.dev. It uses your [atproto](https://atproto.com) account, which is the kind Bluesky has. Sign in once, with your handle:

```bash
autocue login alice.bsky.social
```

Your browser opens your account's own page, where you enter your password and allow access. Autocue never sees the password. It asks to add and change `place.wisp.fs` records and their files, and it cannot post or read anything private. Then:

```bash
autocue publish
```

```text
https://demos.autocue.dev/alice.bsky.social/plan-your-day/
```

The last part comes from the title. Pass `--name` to choose it. To publish a new version at the same address, pass `--replace`.

:::caution
Everything you publish is public, and others can keep copies. That includes the script, the spec, and the facts in the Recording tab.
:::

### Where it is kept

The demo is in your own account, in the format that [wisp.place](https://wisp.place) uses for websites. demos.autocue.dev reads it from there, so it also works as a site at `https://sites.wisp.place/<handle>/<name>`.

To take a demo down, delete its record. Autocue does not ask for permission to delete, so use a tool such as [PDSls](https://pdsls.dev): open your account, then `place.wisp.fs`, then the demo. Its page stops working within a minute.

A sign-in can last about two weeks. When it ends, run `autocue login` again. `autocue logout` ends it sooner. The file that holds it is `~/.config/autocue/account.json`, and only you can read it.

To report a demo that should not be on demos.autocue.dev, [open an issue](https://github.com/dxos/autocue/issues).

## What the page shows

Captions are on when the page opens. Viewers turn them off with the button under the video, or with `C`, and the page remembers. Beside the video are:

- **Chapters**, to jump to a step.
- **Spec**, when the flow names one. The line being shown is marked as the video plays.
- **Recording**: when and where it was made, the commit, the browser, and the facts from your config.
- **Script**, the source of the flow.
- **Prompt**, which asks an agent to record the demo again.

Press `?` on the page for its keyboard shortcuts. An address such as `index.html#plan-your-day:12` opens a demo at 12 seconds.

Anyone with the page can read all of this. Check the Script and Recording tabs before you share it.

**Download** has the video, its captions, and the whole bundle if you packed it with `--zip`.

## Commit the flow first

`pack` checks that the flow is committed just as it was recorded. Otherwise, nobody else could record the same demo. For a draft, use `--allow-dirty`.

It warns you when the commit is not pushed yet. For GitHub and GitLab, it links to the script and the spec at that commit.

## Several demos on one page

Give each take its own directory, then pack them together:

```bash
autocue --out takes/plan record plan.flow.mjs
autocue --out takes/share record share.flow.mjs
autocue pack takes/plan takes/share --to site --title "Todo demos"
```

## Upload it to your own bucket

`upload` puts a bundle in an S3-compatible bucket, such as Amazon S3, Cloudflare R2 or MinIO, and prints its address. Describe the bucket in the config:

```ts
upload: {
  endpoint: 'https://<account>.r2.cloudflarestorage.com',
  bucket: 'demos',
  publicUrl: 'https://demos.example.com',
  prefix: 'todo',
},
```

Set the credentials in the environment, as `AUTOCUE_S3_ACCESS_KEY_ID` and `AUTOCUE_S3_SECRET_ACCESS_KEY`. Autocue also reads the `AWS_` ones. Then:

```bash
autocue upload --name plan-your-day
```

Anyone who can open the bucket's public address can see the demo. Autocue does not change who that is. It will not overwrite a demo unless you pass `--replace`.
