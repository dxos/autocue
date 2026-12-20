import { createServer } from 'node:http';

import { NodeHttpServer } from '@effect/platform-node';
import { Console, Effect, Layer, Option, Path } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { HttpRouter, HttpStaticServer } from 'effect/http';

import { fail, failedTo } from '../AutocueError.ts';
import { compose as composeVideos } from '../Compose.ts';
import { Manifest } from '../Manifest.ts';
import { pack as packTakes } from '../Pack.ts';
import { prepareUpload } from '../Storage.ts';
import { readJson } from '../Timeline.ts';
import { bundle, bundlePath, confirm, print, seconds, settings, yes } from './shared.ts';

export const pack = Command.make(
  'pack',
  {
    takes: Argument.Directory('take', { mustExist: true }).pipe(
      Argument.withDescription(
        'Directories of trimmed takes, for a page with several demos. --out by default',
      ),
      Argument.variadic(),
    ),
    to: Flag.String('to').pipe(
      Flag.withDescription('Where to write it. `bundle` inside --out by default'),
      Flag.optional,
    ),
    title: Flag.String('title').pipe(
      Flag.withDescription("The page's title. The demo's by default"),
      Flag.optional,
    ),
    allowDirty: Flag.Boolean('allow-dirty').pipe(
      Flag.withDescription('Pack a flow that is not committed as it was recorded'),
      Flag.withDefault(false),
    ),
    archive: Flag.Boolean('zip').pipe(
      Flag.withDescription('Put a zip of the bundle inside it, with a link to download it'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ takes, to, title, allowDirty, archive }) {
    const path = yield* Path.Path;
    const { out } = yield* settings;
    const {
      out: bundle,
      files,
      warnings,
    } = yield* packTakes({
      takes: takes.length > 0 ? takes.map((take) => path.resolve(take)) : [out],
      out: Option.match(to, {
        onNone: () => path.join(out, 'bundle'),
        onSome: (value) => path.resolve(value),
      }),
      title: Option.getOrUndefined(title),
      allowDirty,
      archive,
    });
    yield* Effect.forEach(warnings, (warning) => Console.error(`warning: ${warning}`));
    yield* print(
      { bundle, files, warnings },
      `packed ${files.length} files in ${bundle}\nopen ${path.join(bundle, 'index.html')}, or run autocue preview`,
    );
  }),
).pipe(
  Command.withDescription('Make a page that plays the demo, to open, host or send'),
  Command.withExamples([
    { command: 'autocue pack', description: 'Write .autocue/bundle' },
    {
      command: 'autocue pack takes/plan takes/share --to site --title Demos',
      description: 'Put two demos on one page',
    },
  ]),
);

export const preview = Command.make(
  'preview',
  {
    bundle,
    port: Flag.Int('port').pipe(Flag.withDescription('Port to serve on'), Flag.withDefault(4400)),
  },
  Effect.fnUntraced(function* ({ bundle, port }) {
    const path = yield* Path.Path;
    const root = yield* bundlePath(bundle);
    yield* readJson(Manifest, path.join(root, 'autocue.json')).pipe(
      Effect.mapError(() => fail(`${root} is not a bundle. Run \`autocue pack\` first.`)),
    );
    yield* Console.log(`http://127.0.0.1:${port} (Ctrl-C to stop)`);
    return yield* HttpRouter.serve(HttpStaticServer.layer({ root }), {
      disableListenLog: true,
      disableLogger: true,
    }).pipe(
      Layer.provide(NodeHttpServer.layer(() => createServer(), { host: '127.0.0.1', port })),
      Layer.launch,
      Effect.mapError(failedTo(`serve on port ${port}`)),
    );
  }),
).pipe(Command.withDescription('Serve a bundle on this computer'));

export const upload = Command.make(
  'upload',
  {
    bundle,
    name: Flag.String('name').pipe(
      Flag.withDescription("Folder to upload into. The bundle's title by default"),
      Flag.optional,
    ),
    replace: Flag.Boolean('replace').pipe(
      Flag.withDescription('Overwrite what is already at that address'),
      Flag.withDefault(false),
    ),
    yes,
  },
  Effect.fnUntraced(function* ({ bundle, name, replace, yes }) {
    const { config } = yield* settings;
    if (!config.upload) {
      return yield* fail('set `upload` in autocue.config, with the bucket to upload to');
    }
    const { preview, upload } = yield* prepareUpload({
      bundle: yield* bundlePath(bundle),
      target: config.upload,
      name: Option.getOrUndefined(name),
      replace,
    });
    const agreed =
      yes ||
      (yield* confirm({
        value: { uploaded: false, ...preview },
        text: [
          `This uploads to the bucket ${preview.bucket}:`,
          '',
          `The page ${preview.url}`,
          'with these files:',
          ...preview.files.map((file) => `  ${file}`),
          ...(preview.replaces ? ['', 'It replaces the demo that is there now'] : []),
        ].join('\n'),
        question: 'Upload it?',
        otherwise: 'Nothing is uploaded yet. To upload this, run the same command with --yes',
      }));
    if (!agreed) {
      return;
    }
    const result = yield* upload;
    yield* print(result, result.url);
  }),
).pipe(Command.withDescription('Upload a bundle to an S3-compatible bucket, and print its address'));

export const compose = Command.make(
  'compose',
  {
    videos: Argument.File('video', { mustExist: true }).pipe(
      Argument.withDescription('The videos, from left to right'),
      Argument.variadic({ min: 2 }),
    ),
    to: Flag.String('to').pipe(Flag.withDescription('WebM file to write')),
    labels: Flag.String('labels').pipe(
      Flag.withDescription('A label for each, separated by commas. File names by default'),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* ({ videos, to, labels }) {
    const path = yield* Path.Path;
    const names = Option.match(labels, { onNone: () => [], onSome: (text) => text.split(',') });
    const file = path.resolve(to);
    const result = yield* composeVideos({
      panes: videos.map((video, index) => ({
        file: path.resolve(video),
        label: names[index]?.trim() ?? path.basename(video, path.extname(video)),
      })),
      out: file,
      fps: 25,
    });
    yield* print(
      { file, ...result },
      `${seconds(result.seconds)} at ${result.width}x${result.height}: ${file}`,
    );
  }),
).pipe(
  Command.withDescription('Put videos side by side, for a before and after'),
  Command.withExamples([
    {
      command: 'autocue compose before.webm after.webm --to both.webm --labels Before,After',
      description: 'Compare two',
    },
  ]),
);
