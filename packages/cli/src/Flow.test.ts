import { assert, describe, test } from 'vitest';

import { findStep, flowProblem, type Step } from './Flow.ts';

const step = (name: string, rest: Partial<Step> = {}): Step => ({ name, run: () => {}, ...rest });

describe('Flow', () => {
  test('a step is found by its number or its name', () => {
    const steps = [step('Open'), step('Save')];
    assert.deepStrictEqual(
      [1, '2', 'Save', 'save', 0, '3'].map((ref) => findStep(steps, ref)),
      [0, 1, 1, undefined, undefined, undefined],
    );
  });

  test('setup comes first, and people have different names', () => {
    const steps = [step('Seed', { setup: true }), step('Open')];
    assert.isUndefined(flowProblem({ steps }));
    assert.isUndefined(flowProblem({ steps, peers: ['Alice', 'Bob'], boot: ['alice'] }));
    assert.match(flowProblem({ steps: steps.toReversed() }) ?? '', /setup step 2/);
    assert.match(flowProblem({ steps, peers: ['Alice', 'alice'] }) ?? '', /different names/);
    assert.match(flowProblem({ steps, peers: ['Alice', 'Bob'], boot: ['Carol'] }) ?? '', /Carol/);
  });
});
