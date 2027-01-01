'use client';

import { useEffect, useState } from 'react';
import type { ThemeMode } from '@/types';

/**
 * Synchronizes the active Carbon Dark / Ice Light theme with localStorage and
 * the document root `data-theme` attribute across all pages.
 */
export function useTheme(): [ThemeMode, () => void] {
  const [theme, setTheme] = useState<ThemeMode>('dark');

  useEffect(() => {
    void Promise.resolve().then(() => {
      try {
        const savedTheme = localStorage.getItem(
          'vitprep_theme',
        ) as ThemeMode | null;
        if (savedTheme === 'light' || savedTheme === 'dark') {
          setTheme(savedTheme);
          document.documentElement.setAttribute('data-theme', savedTheme);
        } else {
          document.documentElement.setAttribute('data-theme', 'dark');
        }
      } catch {
        // Ignore storage failures
      }
    });
  }, []);

  const toggleTheme = () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    try {
      localStorage.setItem('vitprep_theme', nextTheme);
    } catch {
      // Ignore storage failures
    }
  };

  return [theme, toggleTheme];
}
