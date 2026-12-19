---
title: The demo page
description: What the page shows, and how to host it yourself or put several demos on it.
---

```bash
autocue pack
autocue preview
```

`pack` makes a folder of static files, called a bundle. Its `index.html` plays the video, with its chapters beside it. Open it from your disk, publish it, host it, or send it as a zip.

## Publish it

`autocue publish` puts the demo on autocue.dev, from your Atmosphere account, where people can like it and comment. See [Publish your demo](../../start/publish/).

## Host it yourself

Put the folder on any static host. It needs no server of its own. Safari plays the video only if the host answers range requests, and most do. For a bucket, see [Upload it](#upload-it-to-your-own-bucket).

## What the page shows

Captions are on when the page opens. Viewers turn them off with the button under the video, or with `C`, and the page remembers. Beside the video are:

- **Chapters**, to jump to a step.
- **Spec**, when the flow names one. The line being shown is marked as the video plays.
- **Recording**: when and where it was made, the commit, the browser, and the facts from your config.
- **Script**, the source of the flow.
- **Prompt**, which asks an agent to record the demo again.

Press `?` on the page for its keyboard shortcuts. An address such as `index.html#plan-your-day:12` opens a demo at 12 seconds.

Anyone with the page can read all of this. Check the Script and Recording tabs before you share it. `autocue publish` [leaves your code out](../../start/publish/#if-your-code-is-private) if your repository is private.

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
