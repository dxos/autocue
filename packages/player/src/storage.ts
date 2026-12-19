import { useState } from 'react';

/** A choice the viewer made, kept for their next visit where the browser allows it. */
export const useStored = (key: string, initial: string) => {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(`autocue:${key}`) ?? initial;
    } catch {
      return initial;
    }
  });
  const store = (next: string) => {
    setValue(next);
    try {
      localStorage.setItem(`autocue:${key}`, next);
    } catch {
      // A private window may refuse. The choice then lasts as long as the page.
    }
  };
  return [value, store] as const;
};
