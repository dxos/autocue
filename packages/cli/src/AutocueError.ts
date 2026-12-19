import { stripVTControlCharacters } from 'node:util';

import { Schema } from 'effect';
import { CliError } from 'effect/cli';

/** A failure the person at the terminal can act on. The CLI prints the message and exits 1. */
export class AutocueError extends Schema.TaggedError<AutocueError>()('AutocueError', {
  message: Schema.String,
}) {
  override get [CliError.userMessage]() {
    return this.message;
  }
}

/** Playwright appends a long, terminal-coloured call log to its messages; the first lines say what went wrong. */
export const describeCause = (cause: unknown, lines = 6): string => {
  const message = cause instanceof Error ? cause.message : String(cause);
  return stripVTControlCharacters(message).split('\n').slice(0, lines).join('\n');
};

export const fail = (message: string) => new AutocueError({ message });

/** Wraps a failure with what was being done: `could not read a.json: …`. */
export const failedTo = (doing: string) => (cause: unknown) =>
  fail(`could not ${doing}: ${describeCause(cause)}`);
