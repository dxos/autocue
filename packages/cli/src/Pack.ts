import { Effect, FileSystem, Path } from 'effect';

import { playerHtml } from './Assets.ts';
import { AutocueError, fail, failedTo } from './AutocueError.ts';
import { fileAt, isPushed, readCheckout, sourceUrl } from './Git.ts';
import type { BundledDemo, Manifest } from './Manifest.ts';
import { parseSpec } from './Spec.ts';
import { readJson, readTimeline, type Timeline, writeJson } from './Timeline.ts';
import { Demo } from './Trim.ts';
import { zip } from './Zip.ts';

/**
 * Makes a folder anyone can open: a page that plays the demo, beside the video, its captions and the flow that made it.
 * Everything in it is a static file, so it works from a disk, a bucket or a web server.
 */

export const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'demo';

const MIME = { mp4: 'video/mp4', webm: 'video/webm' };

/** What to ask an agent for, to record the demo again. It starts from the commit, so it gets the same app and flow. */
export const reproducePrompt = (timeline: Timeline, flow: string, reproducible: boolean): string => {
  const { recording, spec, prompt } = timeline;
  const { repository, commit, branch, directory, app, services } = recording;
  const where = [app?.name, app?.environment, recording.url].filter(Boolean).join(', ');
  return [
    ...(reproducible && commit
      ? [
          `Check out commit ${commit}${branch ? ` (branch ${branch})` : ''}${repository ? ` of ${repository}` : ''}.`,
          '',
        ]
      : []),
    `Record the autocue demo "${timeline.title ?? flow}" again.`,
    '',
    `- Flow: ${flow}${reproducible ? ', from the root of the repository' : ''}`,
    ...(reproducible && directory && directory !== '.' ? [`- Run autocue in: ${directory}`] : []),
    ...(spec ? [`- Spec: ${spec}`] : []),
    ...(where ? [`- It was recorded at: ${where}`] : []),
    ...Object.entries(services ?? {}).map(([name, value]) => `- ${name}: ${value}`),
    ...(prompt ? ['', prompt] : []),
    '',
    `Run \`autocue record\` on the flow, watch the result, then run \`autocue pack\`.`,
  ].join('\n');
};

/** JSON that can sit inside a script element, which the first `</script` in it would otherwise end. */
const embed = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const renderPage = (template: string, manifest: Manifest) => {
  const values: Record<string, string> = {
    DESCRIPTION: escapeHtml(manifest.demos[0].description ?? ''),
    MANIFEST: embed(manifest),
    TITLE: escapeHtml(manifest.title),
  };
  return template.replace(/\{\{(DESCRIPTION|MANIFEST|TITLE)\}\}/g, (_, name: string) => values[name] ?? '');
};

export type PackOptions = {
  /** Directories of trimmed takes. */
  takes: ReadonlyArray<string>;
  out: string;
  title?: string | undefined;
  /** Pack a flow that is not what the recorded commit holds. */
  allowDirty: boolean;
  archive: boolean;
};

export const pack = Effect.fn('pack')(
  function* (options: PackOptions) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { out } = options;
    const warnings: Array<string> = [];

    const inOut = (yield* fs.exists(out)) ? yield* fs.readDirectory(out) : [];
    if (inOut.length > 0 && !inOut.includes('autocue.json')) {
      return yield* fail(`${out} holds something that is not a bundle. Pick another --to.`);
    }

    const readTake = Effect.fnUntraced(function* (directory: string) {
      const timeline = yield* readTimeline(directory);
      const trimmed = yield* readJson(Demo, path.join(directory, 'demo.json')).pipe(
        Effect.mapError(() => fail(`${directory} has no trimmed demo. Run \`autocue trim\` first.`)),
      );
      const { flow, recording } = timeline;
      const checkout = flow && (yield* readCheckout(path.dirname(flow.file)));
      const root = checkout?.root ?? path.resolve('.');
      // `realPath`: git reports the root with links resolved, and a temporary directory is often behind one.
      const flowPath =
        flow &&
        path.relative(root, yield* fs.realPath(flow.file).pipe(Effect.orElseSucceed(() => flow.file)));
      const recorded = checkout && recording.commit ? { ...checkout, commit: recording.commit } : undefined;
      const committed =
        recorded && flowPath !== undefined && (yield* fileAt(recorded, flowPath)) === flow?.source;
      if (flow && !committed) {
        const problem = `${flowPath} is not committed as it was recorded, so nobody else can record this demo again`;
        if (!options.allowDirty) {
          return yield* fail(`${problem}. Commit it and record from there, or pass --allow-dirty.`);
        }
        warnings.push(problem);
      }
      if (committed && !(yield* isPushed(recorded))) {
        warnings.push(
          `commit ${recorded.commit.slice(0, 9)} is not pushed, so others cannot check it out yet`,
        );
      }

      const link = (file: string) =>
        committed ? sourceUrl(recording.repository, recording.commit, file) : undefined;
      const findSpec = Effect.gen(function* () {
        if (!timeline.spec) {
          return undefined;
        }
        const [file = '', section] = timeline.spec.split('#');
        const source =
          (recorded && (yield* fileAt(recorded, file))) ||
          (yield* fs.readFileString(path.resolve(root, file)).pipe(Effect.orElseSucceed(() => undefined)));
        const parsed =
          source === undefined
            ? undefined
            : parseSpec(
                file,
                source,
                section,
                trimmed.chapters.map(({ title }) => title),
              );
        if (!parsed) {
          warnings.push(
            `there is no ${source === undefined ? file : `${section} in ${file}`}, so the page has no spec`,
          );
          return undefined;
        }
        const url = link(file);
        return { path: file, ...(section ? { section } : {}), ...(url ? { url } : {}), ...parsed };
      });

      const title =
        timeline.title ?? (flow ? path.basename(flow.file).replace(/(\.flow)?\.\w+$/, '') : 'Demo');
      const scriptUrl = flowPath && link(flowPath);
      const spec = yield* findSpec;
      const { captions } = trimmed;
      return {
        directory,
        trimmed,
        title,
        demo: (id: string): BundledDemo => ({
          id,
          title,
          ...(timeline.description ? { description: timeline.description } : {}),
          seconds: trimmed.seconds,
          width: trimmed.width,
          height: trimmed.height,
          ...(trimmed.voice ? { voice: true } : {}),
          videos: trimmed.videos.map(({ format, file }) => ({ src: `${id}/${file}`, type: MIME[format] })),
          poster: `${id}/${trimmed.poster}`,
          ...(captions
            ? {
                captions: {
                  ...captions,
                  file: `${id}/${captions.file}`,
                  ...(captions.burned ? { burned: `${id}/${captions.burned}` } : {}),
                },
              }
            : {}),
          chapters: trimmed.chapters.map(({ ms, title }) => ({ at: ms / 1000, title })),
          recording,
          ...(flow && flowPath
            ? {
                script: {
                  path: flowPath,
                  file: `${id}/${path.basename(flowPath)}`,
                  source: flow.source,
                  ...(scriptUrl ? { url: scriptUrl } : {}),
                },
                prompt: reproducePrompt(timeline, flowPath, committed === true),
              }
            : {}),
          ...(spec ? { spec } : {}),
        }),
      };
    });

    const takes = yield* Effect.forEach(options.takes, readTake);
    yield* fs.remove(out, { recursive: true, force: true });
    yield* fs.makeDirectory(out, { recursive: true });

    const ids = new Set<string>();
    const demos: Array<BundledDemo> = [];
    const files: Array<string> = [];
    for (const take of takes) {
      const base = slug(take.title);
      let id = base;
      for (let copy = 2; ids.has(id); copy++) {
        id = `${base}-${copy}`;
      }
      ids.add(id);
      const demo = take.demo(id);
      demos.push(demo);
      yield* fs.makeDirectory(path.join(out, id));
      const { videos, poster, captions } = take.trimmed;
      const names = [
        ...videos.map(({ file }) => file),
        poster,
        ...[captions?.file, captions?.burned].flatMap((name) => name ?? []),
      ];
      for (const name of names) {
        yield* fs.copyFile(path.join(take.directory, name), path.join(out, id, name));
        files.push(`${id}/${name}`);
      }
      if (demo.script) {
        yield* fs.writeFileString(path.join(out, demo.script.file), demo.script.source);
        files.push(demo.script.file);
      }
    }

    const [first, ...others] = demos;
    if (!first) {
      return yield* fail('there is nothing to pack');
    }
    const title = options.title ?? (others.length === 0 ? first.title : 'Demos');
    const archive = options.archive ? `${slug(title)}.zip` : undefined;
    const manifest: Manifest = {
      format: 'autocue@2',
      title,
      ...(archive ? { archive } : {}),
      demos: [first, ...others],
    };
    yield* writeJson(path.join(out, 'autocue.json'), manifest);
    yield* fs.writeFileString(path.join(out, 'index.html'), renderPage(yield* playerHtml, manifest));
    files.push('autocue.json', 'index.html');
    if (archive) {
      const contents = yield* Effect.forEach(files, (name) =>
        Effect.map(fs.readFile(path.join(out, name)), (data) => ({ name, data })),
      );
      yield* fs.writeFile(path.join(out, archive), zip(contents));
      files.push(archive);
    }
    return { out, manifest, files, warnings };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('pack the demo')(error))),
);
