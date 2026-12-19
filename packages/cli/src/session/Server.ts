import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

import { NodeHttpServer } from '@effect/platform-node';
import { ByteSize, Deferred, Effect, FileSystem, Path, Schema } from 'effect';
import { HttpIncomingMessage, HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http';

import { AutocueError, fail, failedTo } from '../AutocueError.ts';
import { writeJson } from '../Timeline.ts';
import {
  type ControlInput,
  type ControlName,
  Controls,
  Inputs,
  isControlName,
  isOpName,
  type Take,
} from './Ops.ts';
import type { Session } from './Session.ts';

/**
 * Listening on loopback keeps other machines out, but not the pages the user's browser has open: any of them can post
 * here without reading the reply, and this server runs arbitrary script. Such a request cannot carry a custom header,
 * so a token in one keeps them out.
 */
export const TOKEN_HEADER = 'x-autocue-token';

/** `session.json` in the take's directory, which is how other commands find the session. */
export const SessionFile = Schema.Struct({ url: Schema.String, token: Schema.String, pid: Schema.Int });
export const sessionFile = (out: string) => Effect.map(Path.Path, (path) => path.join(out, 'session.json'));

const Command = Schema.Struct({ op: Schema.String, input: Schema.Unknown });

const matches = (given: string | undefined, token: string) =>
  given !== undefined &&
  given.length === token.length &&
  timingSafeEqual(Buffer.from(given), Buffer.from(token));

/** Serves the session until `stop` is asked for, and answers with the take. */
export const serveSession = Effect.fn('serveSession')(function* (session: Session, out: string) {
  const fs = yield* FileSystem.FileSystem;
  const scope = yield* Effect.scope;
  const token = randomUUID();
  const stopped = yield* Deferred.make<Take>();

  const controls: {
    [Name in ControlName]: (input: ControlInput<Name>) => Effect.Effect<unknown, AutocueError>;
  } = {
    abort: () => session.abort.pipe(Effect.as({})),
    // Answered at once, as a flow can take far longer than a request should: `status` says how it goes.
    run: Effect.fnUntraced(function* (input) {
      if (session.running()) {
        return yield* fail('a run is already in progress. Wait for it, or `autocue abort`.');
      }
      yield* session.run(input).pipe(Effect.forkIn(scope, { startImmediately: true }));
      return {};
    }),
    status: () => Effect.sync(session.status),
    steps: (input) => session.steps(input.file),
    stop: () => session.finish.pipe(Effect.tap((take) => Deferred.succeed(stopped, take))),
  };
  const inputs: { [Name in ControlName]: Schema.ConstraintDecoder<ControlInput<Name>> } = Controls;
  const control = <Name extends ControlName>(name: Name, raw: unknown) =>
    Schema.decodeUnknownEffect(inputs[name])(raw, { onExcessProperty: 'error' }).pipe(
      Effect.mapError(failedTo(name)),
      Effect.flatMap((input) => controls[name](input)),
    );

  const answer = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    // Before the body is read, so a caller without the token cannot make this process hold anything.
    if (!matches(request.headers[TOKEN_HEADER], token)) {
      return HttpServerResponse.jsonUnsafe(
        { ok: false, error: `missing or wrong ${TOKEN_HEADER}` },
        { status: 403 },
      );
    }
    const result = yield* Effect.gen(function* () {
      const body = yield* request.json.pipe(
        Effect.mapError(() => fail('the body is not JSON, or is over 64 KB')),
      );
      const { op, input } = yield* Schema.decodeUnknownEffect(Command)(body).pipe(
        Effect.mapError(failedTo('read the op')),
      );
      if (isOpName(op)) {
        return yield* session.perform(op, input);
      }
      return isControlName(op)
        ? yield* control(op, input)
        : yield* fail(`there is no op ${op}. Ops are ${Object.keys(Inputs).toSorted().join(', ')}.`);
    }).pipe(
      Effect.flatMap((result) =>
        // Inside the recovery below: `eval` can return something JSON cannot hold.
        Effect.try({
          try: () => HttpServerResponse.jsonUnsafe({ ok: true, result }),
          catch: failedTo('send the result'),
        }),
      ),
      // A gesture that failed is something to act on. Ending the session would lose the recording of it.
      Effect.catch((error) =>
        Effect.succeed(HttpServerResponse.jsonUnsafe({ ok: false, error: error.message })),
      ),
    );
    return result;
  }).pipe(Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.kibibytes(64)));

  const server = yield* HttpServer.HttpServer;
  yield* HttpServer.serveEffect(answer);
  const { address } = server;
  if (address._tag === 'UnixPathAddress') {
    return yield* fail('the session server has no port');
  }
  const url = `http://127.0.0.1:${address.port}`;
  const file = yield* sessionFile(out);
  yield* Effect.acquireRelease(
    // Empty with its permissions first, so the token is never in a file others can read. Then renamed, so a command
    // that is waiting for the session never reads half of it.
    fs
      .writeFileString(`${file}.new`, '', { mode: 0o600 })
      .pipe(
        Effect.andThen(writeJson(`${file}.new`, { url, token, pid: process.pid })),
        Effect.andThen(fs.rename(`${file}.new`, file)),
        Effect.mapError(failedTo(`write ${file}`)),
      ),
    () => Effect.ignore(fs.remove(file)),
  );
  return { url, stopped: Deferred.await(stopped) };
});

export const serverLayer = NodeHttpServer.layerServer(() => createServer(), {
  host: '127.0.0.1',
  port: 0,
  gracefulShutdownTimeout: '2 seconds',
});
