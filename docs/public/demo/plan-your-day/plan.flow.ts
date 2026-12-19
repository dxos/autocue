import { defineFlow } from '@dxos/autocue';

export default defineFlow({
  title: 'Plan your day',
  description: 'Add tasks, finish one, and share the list.',
  spec: 'examples/todo/SPEC.md#Planning',
  steps: [
    {
      name: 'Start with one task',
      setup: true,
      run: async ({ demo }) => {
        await demo.fill({ selector: '[name=title]', value: 'Water the plants' });
        await demo.press({ key: 'Enter' });
      },
    },
    {
      name: 'Add a task',
      subtitle: 'Type it and press Enter',
      narration: 'Adding a task takes one line. Type it, and press Enter.',
      done: ({ page }) => page.getByText('Book the train').isVisible(),
      run: async ({ demo }) => {
        await demo.type({ selector: '[name=title]', value: 'Book the train' });
        await demo.press({ key: 'Enter' });
        await demo.waitFor({ text: 'Book the train' });
      },
    },
    {
      name: 'Finish a task',
      subtitle: 'Then see only what is done',
      run: async ({ demo, page }) => {
        await demo.click({ selector: 'li input' });
        await demo.click({ selector: '[data-filter=done]' });
        await page.locator('li').first().waitFor();
      },
    },
    {
      name: 'Share the list',
      subtitle: 'Anyone with the link can open it',
      narration: 'When the plan is ready, share the list with a link.',
      run: async ({ demo }) => {
        await demo.click({ selector: '#share' });
        await demo.waitFor({ selector: 'dialog[open]' });
        await demo.sleep({ ms: 600 });
        await demo.click({ selector: 'dialog button' });
      },
    },
  ],
});
