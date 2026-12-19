import { createServer } from 'node:http';

import { NodeHttpServer } from '@effect/platform-node';
import { Effect } from 'effect';
import { HttpServer } from 'effect/http';

import { fail } from './AutocueError.ts';

/** A server that only this computer can reach, on any free port. */
export const localServer = NodeHttpServer.layerServer(() => createServer(), {
  host: '127.0.0.1',
  port: 0,
  gracefulShutdownTimeout: '2 seconds',
});

export const localPort = Effect.gen(function* () {
  const { address } = yield* HttpServer.HttpServer;
  return address._tag === 'UnixPathAddress' ? yield* fail('the server has no port') : address.port;
});
