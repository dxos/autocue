import { Result } from 'effect';
import { assert, describe, test } from 'vitest';

import { parseAssignments } from './Ops.ts';

const parse = (...words: Array<string>) => Result.getOrThrow(parseAssignments('click', words));

describe('Ops', () => {
  test('a value is text where text is wanted, and JSON elsewhere', () => {
    assert.deepStrictEqual(parse('text=42', 'timeout=2000', 'exact=true', 'button=right'), {
      text: '42',
      timeout: 2000,
      exact: true,
      button: 'right',
    });
    assert.deepStrictEqual(parse('selector=[data-id="a=b"]'), { selector: '[data-id="a=b"]' });
    assert.deepStrictEqual(Result.getOrThrow(parseAssignments('drag', ['fromPoint={"x":1,"y":2}'])), {
      fromPoint: { x: 1, y: 2 },
    });
  });

  test('a single JSON object is the whole input', () => {
    assert.deepStrictEqual(parse('{"text":"Save"}'), { text: 'Save' });
    assert.throws(() => parse('{"text":'), /could not read the input/);
  });

  test('what does not fit is explained', () => {
    assert.throws(() => parse('Save'), /not key=value/);
    assert.throws(() => parse('selctor=#a'), /it takes .*selector/);
    assert.throws(() => parse('timeout=soon'), /not a valid timeout/);
  });
});
