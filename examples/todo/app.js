const KEY = 'todo';
/** The list everyone with the link shares, or null for one kept in this browser. */
const shared = new URLSearchParams(location.search).get('list');
const list = document.querySelector('ul');
const form = document.querySelector('form');
const dialog = document.querySelector('dialog');
let tasks = shared ? [] : JSON.parse(localStorage.getItem(KEY) ?? '[]');
let filter = 'all';

const save = () => {
  if (shared) {
    fetch(`/lists/${shared}`, { method: 'POST', body: JSON.stringify(tasks) });
  } else {
    localStorage.setItem(KEY, JSON.stringify(tasks));
  }
  render();
};

const render = () => {
  const shown = tasks.filter(({ done }) => filter === 'all' || done === (filter === 'done'));
  list.replaceChildren(
    ...shown.map((task) => {
      const item = document.createElement('li');
      item.className = task.done ? 'done' : '';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = task.done;
      box.setAttribute('aria-label', task.title);
      box.addEventListener('change', () => {
        task.done = box.checked;
        save();
      });
      const title = document.createElement('span');
      title.textContent = task.title;
      const details = document.createElement('a');
      details.href = `task.html?title=${encodeURIComponent(task.title)}`;
      details.textContent = 'Details';
      item.append(box, title, details);
      return item;
    }),
  );
  const open = tasks.filter(({ done }) => !done).length;
  document.querySelector('#count').textContent = `${open} open`;
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
};

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = form.elements.title.value.trim();
  if (title) {
    tasks.push({ title, done: false });
    form.reset();
    save();
  }
});
document.querySelector('nav').addEventListener('click', ({ target }) => {
  if (target.dataset.filter) {
    filter = target.dataset.filter;
    render();
  }
});
document.querySelector('#share').addEventListener('click', () => dialog.showModal());
dialog.querySelector('button').addEventListener('click', () => dialog.close());
if (shared) {
  document.querySelector('h1').textContent = 'Our list';
  new EventSource(`/lists/${shared}`).addEventListener('message', ({ data }) => {
    tasks = JSON.parse(data);
    render();
  });
}

render();
console.info('todo ready');
