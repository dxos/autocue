import { Result, Schema } from 'effect';

import { type AutocueError, fail, failedTo } from '../AutocueError.ts';

const optional = Schema.optionalKey;

const peer = {
  /** Whose browser, in a demo with several people. The first by default. */
  peer: optional(Schema.String),
};
const target = {
  ...peer,
  /** Any Playwright selector: CSS, `text=`, `role=button[name="Save"]`, `data-testid=…`. */
  selector: optional(Schema.String),
  /** Visible text, instead of a selector. */
  text: optional(Schema.String),
  /** Match `text` whole and case-sensitively. */
  exact: optional(Schema.Boolean),
  timeout: optional(Schema.Finite),
};
const gesture = {
  ...target,
  /** What the feed calls the target. Its accessible name by default. */
  label: optional(Schema.String),
  dwell: optional(Schema.Finite),
};
const point = optional(Schema.Struct({ x: Schema.Finite, y: Schema.Finite }));

/**
 * Every gesture, with its input. The same names and inputs work from a flow (`demo.click({ … })`) and from the shell
 * (`autocue do click …`).
 */
export const Inputs = {
  goto: Schema.Struct({ ...peer, url: optional(Schema.String) }),
  click: Schema.Struct({
    ...gesture,
    button: optional(Schema.Literals(['left', 'right', 'middle'])),
    double: optional(Schema.Boolean),
  }),
  fill: Schema.Struct({ ...gesture, value: Schema.String }),
  type: Schema.Struct({ ...gesture, value: Schema.String, delay: optional(Schema.Finite) }),
  press: Schema.Struct({ ...peer, key: Schema.String }),
  hover: Schema.Struct(gesture),
  drag: Schema.Struct({
    ...peer,
    from: optional(Schema.String),
    to: optional(Schema.String),
    fromPoint: point,
    toPoint: point,
    label: optional(Schema.String),
    duration: optional(Schema.Finite),
  }),
  scroll: Schema.Struct({ ...target, by: optional(Schema.Finite), duration: optional(Schema.Finite) }),
  waitFor: Schema.Struct({
    ...target,
    state: optional(Schema.Literals(['visible', 'hidden', 'attached', 'detached'])),
  }),
  text: Schema.Struct({ ...target, limit: optional(Schema.Finite) }),
  count: Schema.Struct(target),
  eval: Schema.Struct({ ...peer, expr: Schema.String, label: optional(Schema.String) }),
  note: Schema.Struct({ ...peer, text: Schema.String, detail: optional(Schema.String) }),
  screenshot: Schema.Struct({ ...peer, name: optional(Schema.String), fullPage: optional(Schema.Boolean) }),
  caption: Schema.Struct({
    value: Schema.String,
    subtitle: optional(Schema.String),
    hold: optional(Schema.Finite),
  }),
  clearCaption: Schema.Struct({}),
  title: Schema.Struct({
    value: Schema.String,
    subtitle: optional(Schema.String),
    /** Milliseconds the title stays up alone. */
    open: optional(Schema.Finite),
    /** Keep it as a band across the top afterwards. */
    band: optional(Schema.Boolean),
  }),
  speed: Schema.Struct({ factor: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(1)) }),
  sleep: Schema.Struct({ ms: Schema.Finite }),
  countdown: Schema.Struct({ from: optional(Schema.Int), wait: optional(Schema.Boolean) }),
  cut: Schema.Struct({}),
};

export type OpName = keyof typeof Inputs;
export type OpInput<Name extends OpName> = (typeof Inputs)[Name]['Type'];

type Results = {
  goto: { url: string };
  text: { text: string };
  count: { count: number };
  eval: { value: unknown };
  screenshot: { file: string };
  cut: { cut: boolean };
};
export type OpResult<Name extends OpName> = Name extends keyof Results ? Results[Name] : Record<never, never>;

type Args<Input> = Record<never, never> extends Input ? [input?: Input] : [input: Input];

/** The gestures as a flow calls them. */
export type Demo = {
  readonly [Name in OpName]: (...args: Args<OpInput<Name>>) => Promise<OpResult<Name>>;
};

export const isOpName = (name: string): name is OpName => Object.hasOwn(Inputs, name);

/** What steers a session rather than the page. */
export const Controls = {
  run: Schema.Struct({
    file: optional(Schema.String),
    /** A step's number from 1, or its name. */
    from: optional(Schema.Union([Schema.Finite, Schema.String])),
    until: optional(Schema.Union([Schema.Finite, Schema.String])),
    /** Start a new take: reload the app and bring it to `from` off camera. */
    restart: optional(Schema.Boolean),
    /** Count down before the first step on camera, as a manual session does. */
    countdown: optional(Schema.Boolean),
  }),
  steps: Schema.Struct({ file: optional(Schema.String) }),
  status: Schema.Struct({}),
  abort: Schema.Struct({}),
  stop: Schema.Struct({}),
};
export type ControlName = keyof typeof Controls;
export type ControlInput<Name extends ControlName> = (typeof Controls)[Name]['Type'];
export const isControlName = (name: string): name is ControlName => Object.hasOwn(Controls, name);

export const StepResult = Schema.Struct({
  step: Schema.Int,
  name: Schema.String,
  ok: Schema.Boolean,
  /** Run off camera to prepare a later step, or `skipped` because its result already held. */
  replayed: optional(Schema.Boolean),
  skipped: optional(Schema.Boolean),
  error: optional(Schema.String),
  screenshot: optional(Schema.String),
});
export type StepResult = typeof StepResult.Type;

export const RunStatus = Schema.Struct({
  /** `cued` is waiting for someone to press play. */
  state: Schema.Literals(['idle', 'replaying', 'setup', 'cued', 'running', 'done', 'failed', 'aborted']),
  file: optional(Schema.String),
  steps: Schema.Array(Schema.String),
  /** The step in flight, from 1. */
  current: optional(Schema.Int),
  /** The step a bare `run` starts from, or null when the flow is finished. */
  next: Schema.NullOr(Schema.Int),
  results: Schema.Array(StepResult),
  error: optional(Schema.String),
});
export type RunStatus = typeof RunStatus.Type;

/** What `stop` answers. */
export const Take = Schema.Struct({
  video: optional(Schema.String),
  seconds: optional(Schema.Finite),
  timeline: optional(Schema.String),
  warning: optional(Schema.String),
});
export type Take = typeof Take.Type;

/**
 * The input a shell writes as `selector="#save" timeout=2000 exact=true`. A value is taken as JSON where the input
 * wants something other than a string, and as text where it wants one, so `value=42` types "42".
 */
export const parseAssignments = (
  name: OpName | ControlName,
  words: ReadonlyArray<string>,
): Result.Result<Record<string, unknown>, AutocueError> =>
  Result.gen(function* () {
    const only = words[0];
    if (words.length === 1 && only?.startsWith('{')) {
      return yield* parseObject(only).pipe(Result.mapError(failedTo('read the input')));
    }
    const fields: Record<string, Schema.Constraint> = isOpName(name)
      ? Inputs[name].fields
      : Controls[name].fields;
    const input: Record<string, unknown> = {};
    for (const word of words) {
      const at = word.indexOf('=');
      if (at < 1) {
        return yield* Result.fail(fail(`${word} is not key=value`));
      }
      const key = word.slice(0, at);
      const text = word.slice(at + 1);
      const field = Object.hasOwn(fields, key) ? fields[key] : undefined;
      if (!field) {
        const known = Object.keys(fields);
        return yield* Result.fail(
          fail(
            `${name} has no ${key}${known.length > 0 ? ` (it takes ${known.join(', ')})` : ' (it takes nothing)'}`,
          ),
        );
      }
      input[key] = Schema.is(field)(text)
        ? text
        : yield* parseJson(text).pipe(Result.mapError(() => fail(`${key}=${text} is not a valid ${key}`)));
    }
    return input;
  });

const parseJson = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown));
const parseObject = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);
