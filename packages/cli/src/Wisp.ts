import { Schema } from 'effect';

/**
 * A `place.wisp.fs` record: a folder of files, kept in the publisher's own atproto repository. wisp.place defined it, so
 * what autocue publishes is also a site there.
 */

export const COLLECTION = 'place.wisp.fs';

/** How many files wisp.place reads from one record. It splits larger sites over several. */
export const MAX_FILES = 250;

export const Blob = Schema.Struct({
  $type: Schema.Literal('blob'),
  ref: Schema.Struct({ $link: Schema.String }),
  mimeType: Schema.String,
  size: Schema.Int,
});
export type Blob = typeof Blob.Type;

export type File = {
  readonly $type?: string;
  readonly type: 'file';
  readonly blob: Blob;
  readonly mimeType?: string;
  readonly encoding?: string;
};
export type Directory = {
  readonly $type?: string;
  readonly type: 'directory';
  readonly entries: ReadonlyArray<{ readonly name: string; readonly node: File | Directory }>;
};

const File = Schema.Struct({
  $type: Schema.optionalKey(Schema.String),
  type: Schema.Literal('file'),
  blob: Blob,
  mimeType: Schema.optionalKey(Schema.String),
  encoding: Schema.optionalKey(Schema.String),
});
const Directory = Schema.Struct({
  $type: Schema.optionalKey(Schema.String),
  type: Schema.Literal('directory'),
  entries: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      node: Schema.Union([File, Schema.suspend((): Schema.Codec<Directory> => Directory)]),
    }),
  ),
});

export const Site = Schema.Struct({
  $type: Schema.Literal(COLLECTION),
  site: Schema.String,
  root: Directory,
  fileCount: Schema.optionalKey(Schema.Int),
  createdAt: Schema.String,
});
export type Site = typeof Site.Type;

/** The record for files by their path. `mimeTypes` are what the files are, whatever the server made of their bytes. */
export const makeSite = (
  site: string,
  files: ReadonlyMap<string, { blob: Blob; mimeType: string }>,
  createdAt: Date,
): Site => {
  type Folder = Map<string, Folder | File>;
  const root: Folder = new Map();
  for (const [path, { blob, mimeType }] of files) {
    const names = path.split('/');
    const name = names.pop() ?? path;
    let folder = root;
    for (const part of names) {
      const next = folder.get(part);
      const child: Folder = next instanceof Map ? next : new Map();
      folder.set(part, child);
      folder = child;
    }
    folder.set(name, { $type: `${COLLECTION}#file`, type: 'file', blob, mimeType });
  }
  const directory = (folder: Folder): Directory => ({
    $type: `${COLLECTION}#directory`,
    type: 'directory',
    entries: [...folder].map(([name, node]) => ({
      name,
      node: node instanceof Map ? directory(node) : node,
    })),
  });
  return {
    $type: COLLECTION,
    site,
    root: directory(root),
    fileCount: files.size,
    createdAt: createdAt.toISOString(),
  };
};

/** The files in a record, by their path. */
export const siteFiles = ({ root }: Site): ReadonlyMap<string, File> => {
  const files = new Map<string, File>();
  const visit = (directory: Directory, prefix: string) => {
    for (const { name, node } of directory.entries) {
      if (node.type === 'file') {
        files.set(`${prefix}${name}`, node);
      } else {
        visit(node, `${prefix}${name}/`);
      }
    }
  };
  visit(root, '');
  return files;
};
