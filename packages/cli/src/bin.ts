#!/usr/bin/env node
import { NodeHttpClient, NodeRuntime, NodeServices } from '@effect/platform-node';
import { Effect, Layer } from 'effect';
import { Command } from 'effect/cli';

import { cli } from './Cli.ts';
import { Ffmpeg } from './Ffmpeg.ts';
import { VERSION } from './Version.ts';

// Node's own HTTP client rather than `fetch`, which gives up on a reply after five minutes: encoding can take longer.
const services = Ffmpeg.layer.pipe(
  Layer.provideMerge(NodeServices.layer),
  Layer.merge(NodeHttpClient.layerNodeHttp),
);

cli.pipe(Command.run({ version: VERSION }), Effect.provide(services), NodeRuntime.runMain);
