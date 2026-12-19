import { Effect, Schema } from 'effect';
import type { Page } from 'playwright';

import { fail, failedTo } from './AutocueError.ts';
import { importDefault } from './ImportModule.ts';
import type { Demo } from './session/Ops.ts';

/** One person in the demo: the gestures, and their Playwright page for anything the gestures do not cover. */
export type Peer = Demo & { readonly page: Page };

export type StepContext = {
  readonly demo: Demo;
  /** The Playwright page. */
  readonly page: Page;
  /** A person named in the flow's `peers`. */
  readonly peer: (name: string) => Peer;
  /** Aborted when `autocue abort` stops this step. */
  readonly signal: AbortSignal;
};

export type Step = {
  /** Names the chapter. */
  readonly name: string;
  /** Shown on screen while the step runs. The name by default; `false` for none. */
  readonly caption?: string | false;
  readonly subtitle?: string;
  /** What the voice-over says. The name by default; `false` for silence. */
  readonly narration?: string | false;
  /** Prepares the app off camera. Must come before the steps that are on camera. */
  readonly setup?: boolean;
  /** Milliseconds to hold after the step. */
  readonly pace?: number;
  /** Answers true when the step's result already holds, so a replay can skip it. */
  readonly done?: (context: StepContext) => boolean | Promise<boolean>;
  readonly run: (context: StepContext) => unknown;
};

export type Flow = {
  readonly title?: string;
  readonly description?: string;
  /** Where the demo starts, relative to the configured `url`. */
  readonly url?: string;
  /** The specification this demo shows: a path from the repository root, and optionally `#` and a section. */
  readonly spec?: string;
  /** Sentences added to the prompt that asks an agent to record this again. */
  readonly prompt?: string;
  /** Two or more people, each in a browser of their own, recorded side by side. */
  readonly peers?: ReadonlyArray<string>;
  /** The people whose app is opened before the first step. Everyone by default. */
  readonly boot?: ReadonlyArray<string>;
  readonly steps: ReadonlyArray<Step>;
};

/** Identity, for type checking a flow. A flow is a plain object, so importing this is optional. */
export const defineFlow = (flow: Flow): Flow => flow;

const optional = Schema.optionalKey;
const isFunction = { expected: 'a function' };
const StepSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  caption: optional(Schema.Union([Schema.String, Schema.Literal(false)])),
  subtitle: optional(Schema.String),
  narration: optional(Schema.Union([Schema.String, Schema.Literal(false)])),
  setup: optional(Schema.Boolean),
  pace: optional(Schema.Finite),
  done: optional(
    Schema.declare((value): value is NonNullable<Step['done']> => typeof value === 'function', isFunction),
  ),
  run: Schema.declare((value): value is Step['run'] => typeof value === 'function', isFunction),
});
const FlowSchema = Schema.Struct({
  title: optional(Schema.String),
  description: optional(Schema.String),
  url: optional(Schema.String),
  spec: optional(Schema.String),
  prompt: optional(Schema.String),
  peers: optional(Schema.Array(Schema.NonEmptyString)),
  boot: optional(Schema.Array(Schema.NonEmptyString)),
  steps: Schema.NonEmptyArray(StepSchema),
});

export const peerKey = (name: string) => name.trim().toLowerCase();

/** Why a well-formed flow still cannot run, or undefined when it can. */
export const flowProblem = (flow: Flow): string | undefined => {
  const peers = (flow.peers ?? []).map(peerKey);
  if (peers.length === 1 || new Set(peers).size !== peers.length) {
    return '`peers` needs two or more different names';
  }
  const stranger = flow.boot?.find((name) => !peers.includes(peerKey(name)));
  if (stranger !== undefined) {
    return `\`boot\` names ${stranger}, who is not in \`peers\``;
  }
  const firstOnCamera = flow.steps.findIndex((step) => !step.setup);
  const late = flow.steps.findIndex(
    (step, index) => step.setup && firstOnCamera !== -1 && index > firstOnCamera,
  );
  return late === -1 ? undefined : `setup step ${late + 1} comes after a step that is on camera`;
};

export const loadFlow = Effect.fn('loadFlow')(function* (file: string) {
  const raw = yield* importDefault(file);
  const flow: Flow = yield* Schema.decodeUnknownEffect(FlowSchema)(raw, { onExcessProperty: 'error' }).pipe(
    Effect.mapError(failedTo(`use ${file} as a flow`)),
  );
  const problem = flowProblem(flow);
  if (problem !== undefined) {
    return yield* fail(`${file}: ${problem}`);
  }
  return flow;
});

/** The index of a step named as a person would: its number from 1, or its name. Undefined when there is none. */
export const findStep = (steps: ReadonlyArray<Step>, ref: string | number): number | undefined => {
  const number = typeof ref === 'number' ? ref : /^\d+$/.test(ref) ? Number(ref) : undefined;
  const index = number === undefined ? steps.findIndex(({ name }) => name === ref) : number - 1;
  return index >= 0 && index < steps.length ? index : undefined;
};
