import { useState, useEffect } from 'react';

export default function SidebarToggle() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (!sidebar || !overlay) return;

    if (open) {
      // Override mobile-hidden classes
      sidebar.classList.remove('max-lg:invisible', 'max-lg:-translate-x-full');
      sidebar.classList.add('max-lg:visible', 'max-lg:translate-x-0');
      overlay.style.opacity = '1';
      overlay.style.visibility = 'visible';
      document.body.style.overflow = 'hidden';
    } else {
      // Restore mobile-hidden classes
      sidebar.classList.remove('max-lg:visible', 'max-lg:translate-x-0');
      sidebar.classList.add('max-lg:-translate-x-full');
      overlay.style.opacity = '0';
      const timer = setTimeout(() => {
        sidebar.classList.add('max-lg:invisible');
        overlay.style.visibility = 'hidden';
      }, 300);
      document.body.style.overflow = '';
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    const overlay = document.getElementById('sidebar-overlay');
    const handleClick = () => setOpen(false);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) setOpen(false);
    };
    overlay?.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      overlay?.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <button
      onClick={() => setOpen(!open)}
      aria-label="Toggle sidebar"
      aria-expanded={open}
      className="lg:hidden p-2 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] hover:text-[var(--color-text)] transition-colors"
    >
      <span className="material-symbols-outlined text-xl">{open ? 'close' : 'menu'}</span>
    </button>
  );
}
