import { createHash, createHmac } from 'node:crypto';

import { Clock, Config, Effect, FileSystem, Path, Redacted } from 'effect';
import { HttpClient, HttpClientRequest } from 'effect/http';

import { AutocueError, fail, failedTo } from './AutocueError.ts';
import type { Config as AutocueConfig } from './Config.ts';
import { Manifest } from './Manifest.ts';
import { slug } from './Pack.ts';
import { readJson } from './Timeline.ts';

/** Uploads a bundle to any bucket that speaks S3: AWS, Cloudflare R2, MinIO, Backblaze B2, Google Cloud Storage. */

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

/** S3 escapes everything but letters, digits and `-._~`; `encodeURIComponent` leaves five more. */
const encodeSegment = (segment: string) =>
  encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
export const encodeKey = (key: string) => key.split('/').map(encodeSegment).join('/');

export type Credentials = { accessKeyId: string; secretAccessKey: string; sessionToken?: string | undefined };

/** The headers that authorise one request, by AWS Signature Version 4. `url` has its path already escaped. */
export const signRequest = (request: {
  method: string;
  url: URL;
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  credentials: Credentials;
  now: Date;
}): Record<string, string> => {
  const { method, url, payloadHash, region, credentials } = request;
  const time = request.now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = time.slice(0, 8);
  const headers: Record<string, string> = {
    ...request.headers,
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': time,
    ...(credentials.sessionToken ? { 'x-amz-security-token': credentials.sessionToken } : {}),
  };
  const names = Object.keys(headers).toSorted();
  const canonical = [
    method,
    url.pathname,
    url.searchParams.toString(),
    ...names.map((name) => `${name}:${headers[name]?.trim()}`),
    '',
    names.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${date}/${region}/s3/aws4_request`;
  const key = hmac(
    hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, date), region), 's3'),
    'aws4_request',
  );
  const signature = hmac(key, ['AWS4-HMAC-SHA256', time, scope, sha256(canonical)].join('\n')).toString(
    'hex',
  );
  // The HTTP client sets `host` itself.
  const { host: _, ...sent } = headers;
  return {
    ...sent,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  };
};

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.webm': 'video/webm',
  '.zip': 'application/zip',
};

const readCredentials = Effect.gen(function* () {
  const secret = (name: string) =>
    Config.Redacted(`AUTOCUE_S3_${name}`).pipe(Config.orElse(() => Config.Redacted(`AWS_${name}`)));
  const credentials: Credentials = {
    accessKeyId: Redacted.value(yield* secret('ACCESS_KEY_ID')),
    secretAccessKey: Redacted.value(yield* secret('SECRET_ACCESS_KEY')),
    sessionToken: yield* secret('SESSION_TOKEN').pipe(
      Effect.map(Redacted.value),
      Effect.orElseSucceed(() => undefined),
    ),
  };
  return credentials;
}).pipe(
  Effect.mapError(() =>
    fail('set AUTOCUE_S3_ACCESS_KEY_ID and AUTOCUE_S3_SECRET_ACCESS_KEY (or the AWS_ ones) to upload'),
  ),
);

/** Finds where a bundle goes and what is there now, for `upload` to send it. */
export const prepareUpload = Effect.fn('prepareUpload')(
  function* (options: {
    bundle: string;
    target: NonNullable<AutocueConfig['upload']>;
    name?: string | undefined;
    replace: boolean;
  }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const http = yield* HttpClient.HttpClient;
    const { bundle, target } = options;
    const manifest = yield* readJson(Manifest, path.join(bundle, 'autocue.json')).pipe(
      Effect.mapError(() => fail(`${bundle} is not a bundle. Run \`autocue pack\` first.`)),
    );
    const credentials = yield* readCredentials;
    const folder = [target.prefix?.replace(/^\/|\/$/g, ''), slug(options.name ?? manifest.title)]
      .filter(Boolean)
      .join('/');
    const page = `${target.publicUrl.replace(/\/$/, '')}/${encodeKey(folder)}/index.html`;

    const published = http.head(page).pipe(
      Effect.map(({ status }) => status >= 200 && status < 300),
      Effect.mapError(failedTo(`reach ${page}`)),
    );
    const replaces = yield* published;
    if (replaces && !options.replace) {
      return yield* fail(
        `${page} already exists. Pass --replace to overwrite it, or --name for another address.`,
      );
    }

    const put = Effect.fnUntraced(function* (name: string) {
      const body = yield* fs.readFile(path.join(bundle, name));
      const url = new URL(
        `${target.endpoint.replace(/\/$/, '')}/${encodeKey(`${target.bucket}/${folder}/${name}`)}`,
      );
      const contentType = CONTENT_TYPES[path.extname(name)] ?? 'text/plain; charset=utf-8';
      const headers = signRequest({
        method: 'PUT',
        url,
        headers: { 'content-type': contentType, 'cache-control': 'public, max-age=300' },
        payloadHash: sha256(body),
        region: target.region ?? 'auto',
        credentials,
        now: new Date(yield* Clock.currentTimeMillis),
      });
      const response = yield* HttpClientRequest.put(url).pipe(
        HttpClientRequest.setHeaders(headers),
        HttpClientRequest.bodyUint8Array(body, contentType),
        http.execute,
      );
      if (response.status >= 300) {
        const reason = /<Code>(.*?)<\/Code>/.exec(yield* response.text)?.[1] ?? `status ${response.status}`;
        return yield* fail(`the bucket refused ${name}: ${reason}`);
      }
    });
    const entries = yield* fs.readDirectory(bundle, { recursive: true });
    const files = yield* Effect.filter(entries, (name) =>
      path.basename(name).startsWith('.')
        ? Effect.succeed(false)
        : Effect.map(fs.stat(path.join(bundle, name)), ({ type }) => type === 'File'),
    );
    const upload = Effect.gen(function* () {
      // The page goes last, so it never points at files that are not there yet.
      yield* Effect.forEach(
        files.filter((name) => name !== 'index.html'),
        put,
        { concurrency: 4 },
      );
      yield* put('index.html');
      if (!(yield* published)) {
        return yield* fail(
          `uploaded, but ${page} does not answer. Check \`upload.publicUrl\`, and that the bucket is public.`,
        );
      }
      return { url: page, files: files.length };
    }).pipe(
      Effect.mapError((error) =>
        error instanceof AutocueError ? error : failedTo('upload the bundle')(error),
      ),
    );
    return { preview: { url: page, bucket: target.bucket, files: files.toSorted(), replaces }, upload };
  },
  Effect.mapError((error) => (error instanceof AutocueError ? error : failedTo('upload the bundle')(error))),
);
