import { Effect, FileSystem, Schema } from 'effect';
import { HttpClient, HttpClientRequest } from 'effect/http';

import { fail, failedTo } from '../AutocueError.ts';
import { readJson } from '../Timeline.ts';
import { SessionFile, sessionFile, TOKEN_HEADER } from './Server.ts';

const Reply = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true), result: Schema.Unknown }),
  Schema.Struct({ ok: Schema.Literal(false), error: Schema.String }),
]);

/** Sends one op to the session open in `out`. */
export const send = Effect.fn('send')(function* (out: string, op: string, input: unknown = {}) {
  const fs = yield* FileSystem.FileSystem;
  const client = yield* HttpClient.HttpClient;
  const file = yield* sessionFile(out);
  if (!(yield* fs.exists(file).pipe(Effect.orElseSucceed(() => false)))) {
    return yield* fail(`no session is open in ${out}. Start one with \`autocue open\`.`);
  }
  const { url, token } = yield* readJson(SessionFile, file);
  const body = yield* HttpClientRequest.post(url).pipe(
    HttpClientRequest.setHeader(TOKEN_HEADER, token),
    HttpClientRequest.bodyJsonUnsafe({ op, input }),
    client.execute,
    Effect.flatMap((response) => response.json),
    Effect.mapError(() =>
      fail(
        `the session in ${out} is not answering. If it has ended, delete ${file} and run \`autocue open\`.`,
      ),
    ),
  );
  const reply = yield* Schema.decodeUnknownEffect(Reply)(body).pipe(
    Effect.mapError(failedTo('read the reply')),
  );
  return reply.ok ? reply.result : yield* fail(reply.error);
});

export const sendFor = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  out: string,
  op: string,
  input: unknown = {},
) =>
  send(out, op, input).pipe(
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(schema)(result).pipe(Effect.mapError(failedTo('read the reply'))),
    ),
  );

/** Whether a session answers in `out`. */
export const isAnswering = (out: string) =>
  send(out, 'status').pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );

/** Whether a session is open in `out`. Removes the file one leaves behind when it is killed. */
export const isOpen = Effect.fn('isOpen')(function* (out: string) {
  const fs = yield* FileSystem.FileSystem;
  const open = yield* isAnswering(out);
  if (!open) {
    yield* Effect.ignore(fs.remove(yield* sessionFile(out), { force: true }));
  }
  return open;
});
