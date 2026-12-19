import { defineFlow } from '@dxos/autocue';

export default defineFlow({
  title: 'Plan it together',
  description: 'Two people keep one list.',
  url: '/?list=weekend',
  spec: 'examples/todo/SPEC.md#Sharing',
  peers: ['Alice', 'Bob'],
  steps: [
    {
      name: 'Alice adds a task',
      run: async ({ peer }) => {
        await peer('Alice').type({ selector: '[name=title]', value: 'Pack the tent' });
        await peer('Alice').press({ key: 'Enter' });
        await peer('Bob').waitFor({ text: 'Pack the tent' });
      },
    },
    {
      name: 'Bob finishes it',
      subtitle: 'Alice sees it at once',
      run: async ({ peer }) => {
        await peer('Bob').click({ selector: 'li input' });
        await peer('Alice').waitFor({ selector: 'li.done' });
      },
    },
  ],
});
