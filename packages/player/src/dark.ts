import { useLayoutEffect } from 'react';

/** React UI takes its dark colours from a class on the page, which it leaves to whoever uses it. */
export const useDarkClass = (dark: boolean) =>
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
