import { useState, useEffect } from 'react';

export default function ThemeToggle() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('theme');
    const isDark = stored ? stored === 'dark' : true;
    setDark(isDark);
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
  };

  return (
    <button
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="rounded-lg p-2 text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)] transition-colors focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:outline-none btn-press"
    >
      <span
        className="material-symbols-outlined text-xl block"
        style={{
          transition: 'transform 400ms cubic-bezier(0.34,1.56,0.64,1), color 200ms ease',
          transform: dark ? 'rotate(0deg)' : 'rotate(180deg)',
        }}
      >
        {dark ? 'light_mode' : 'dark_mode'}
      </span>
    </button>
  );
}
