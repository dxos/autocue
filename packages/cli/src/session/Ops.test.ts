import { assert, describe, test } from 'vitest';

import { parseAssignments } from './Ops.ts';

const parse = (...words: Array<string>) => parseAssignments('click', words);

describe('Ops', () => {
  test('a value is text where text is wanted, and JSON elsewhere', () => {
    assert.deepStrictEqual(parse('text=42', 'timeout=2000', 'exact=true', 'button=right'), {
      input: { text: '42', timeout: 2000, exact: true, button: 'right' },
    });
    assert.deepStrictEqual(parse('selector=[data-id="a=b"]'), { input: { selector: '[data-id="a=b"]' } });
    assert.deepStrictEqual(parseAssignments('drag', ['fromPoint={"x":1,"y":2}']), {
      input: { fromPoint: { x: 1, y: 2 } },
    });
  });

  test('a single JSON object is the whole input', () => {
    assert.deepStrictEqual(parse('{"text":"Save"}'), { input: { text: 'Save' } });
    assert.property(parse('{"text":'), 'problem');
  });

  test('what does not fit is explained', () => {
    const problem = (...words: Array<string>) => {
      const parsed = parse(...words);
      return 'problem' in parsed ? parsed.problem : undefined;
    };
    assert.match(problem('Save') ?? '', /not key=value/);
    assert.match(problem('selctor=#a') ?? '', /it takes .*selector/);
    assert.match(problem('timeout=soon') ?? '', /not a valid timeout/);
  });
});
