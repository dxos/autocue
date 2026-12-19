const task = (name) => `role=checkbox[name="${name}"]`;

// No title: its card would take seconds out of a demo that has to stay under 20.
export default {
  description: 'Fill a weekend list, tick one off, see what is done, and share it.',
  steps: [
    {
      name: 'Add weekend plans',
      subtitle: 'Type one and press Enter',
      run: async ({ demo }) => {
        for (const value of ['Buy pancake mix', 'Fix the bike', 'Call Grandma']) {
          await demo.type({ selector: 'role=textbox[name="New task"]', value });
          await demo.press({ key: 'Enter' });
          await demo.waitFor({ selector: task(value) });
        }
      },
    },
    {
      name: 'Tick one off',
      run: async ({ demo }) => {
        await demo.click({ selector: task('Buy pancake mix') });
        await demo.waitFor({ text: '2 open' });
      },
    },
    {
      name: 'Show only what is done',
      run: async ({ demo }) => {
        await demo.click({ selector: '[data-filter=done]' });
        await demo.waitFor({ selector: task('Fix the bike'), state: 'detached' });
      },
    },
    {
      name: 'Share the list',
      subtitle: 'Anyone with the link can see it',
      run: async ({ demo }) => {
        await demo.click({ selector: 'role=button[name="Share list"]' });
        await demo.waitFor({ selector: 'role=textbox[name="Link"]' });
      },
    },
  ],
};
