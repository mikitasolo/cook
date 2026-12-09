'use client';

import { useCallback, useEffect, useState } from 'react';
import { THEME_STORAGE_KEY, parseThemeChoice, resolveTheme, type ThemeChoice } from '@/lib/theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function apply(choice: ThemeChoice) {
  document.documentElement.dataset.theme = resolveTheme(choice, matchMedia(DARK_QUERY).matches);
}

/** The theme choice and a setter; follows the OS while the choice is System. */
export function useTheme() {
  // Read once on the client. The choice only shows inside the open account
  // menu, never in server-rendered markup, so this can't mismatch hydration.
  const [choice, setChoiceState] = useState<ThemeChoice>(() =>
    typeof window === 'undefined'
      ? 'system'
      : parseThemeChoice(localStorage.getItem(THEME_STORAGE_KEY))
  );

  useEffect(() => {
    if (choice !== 'system') return;
    const media = matchMedia(DARK_QUERY);
    const follow = () => apply('system');
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, next);
    apply(next);
    setChoiceState(next);
  }, []);

  return { choice, setChoice };
}
