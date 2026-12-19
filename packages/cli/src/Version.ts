import { Effect, Schema } from 'effect';

import { readPackageFile } from './Assets.ts';
import { failedTo } from './AutocueError.ts';

const PackageJson = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

export const version = readPackageFile('package.json').pipe(
  Effect.flatMap(Schema.decodeUnknownEffect(PackageJson)),
  Effect.map(({ version }) => version),
  Effect.mapError(failedTo("read autocue's version")),
);
