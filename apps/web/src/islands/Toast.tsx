import { useState, useEffect, useCallback, useRef } from 'react';

declare global {
  interface Window {
    showToast?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  }
}

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'info' | 'warning' | 'error';
  exiting?: boolean;
}

const iconMap: Record<string, string> = {
  success: 'check_circle',
  info: 'info',
  warning: 'warning',
  error: 'error',
};

const colorMap: Record<string, string> = {
  success: 'var(--color-accent)',
  info: 'var(--color-primary)',
  warning: 'var(--color-warning)',
  error: 'var(--color-danger)',
};

const bgMap: Record<string, string> = {
  success: 'var(--color-accent-subtle, rgba(16,185,129,0.08))',
  info: 'var(--color-primary-subtle, rgba(25,120,229,0.06))',
  warning: 'var(--color-warning-subtle, rgba(245,158,11,0.08))',
  error: 'var(--color-danger-subtle, rgba(239,68,68,0.08))',
};

let nextId = 0;

export default function Toast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismissToast = useCallback((id: number) => {
    // Mark as exiting for exit animation
    setToasts((prev) => prev.map((t) => t.id === id ? { ...t, exiting: true } : t));
    // Remove after exit animation completes
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 200);
  }, []);

  const addToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type }]);
    const timer = window.setTimeout(() => {
      dismissToast(id);
      timersRef.current.delete(id);
    }, 3000);
    timersRef.current.set(id, timer);
  }, [dismissToast]);

  const removeToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) { clearTimeout(timer); timersRef.current.delete(id); }
    dismissToast(id);
  }, [dismissToast]);

  useEffect(() => {
    window.showToast = addToast;
    return () => { delete window.showToast; };
  }, [addToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-label="Notifications"
      style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9990, display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none' }}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderRadius: 12,
            background: 'var(--color-surface)',
            border: `1px solid ${colorMap[toast.type]}40`,
            boxShadow: `0 8px 32px rgba(0,0,0,0.3), inset 0 0 0 1px ${colorMap[toast.type]}10`,
            minWidth: 280,
            maxWidth: 400,
            animation: toast.exiting ? 'toast-out 0.2s ease-in forwards' : 'toast-in 0.3s cubic-bezier(0.34,1.56,0.64,1)',
            pointerEvents: 'auto',
          }}
        >
          <div style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: bgMap[toast.type],
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}>
            <span className="material-symbols-outlined" style={{ color: colorMap[toast.type], fontSize: 18 }}>
              {iconMap[toast.type]}
            </span>
          </div>
          <span style={{ flex: 1, fontSize: 13, color: 'var(--color-heading)', fontWeight: 500, lineHeight: 1.4 }}>{toast.message}</span>
          <button
            onClick={() => removeToast(toast.id)}
            aria-label="Dismiss notification"
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', borderRadius: 6, transition: 'background 150ms ease' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--color-surface-raised)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'none'; }}
          >
            <span className="material-symbols-outlined" style={{ color: 'var(--color-text-muted)', fontSize: 16 }}>close</span>
          </button>
          {/* Progress bar auto-dismiss indicator */}
          <div style={{
            position: 'absolute',
            bottom: 0,
            left: 12,
            right: 12,
            height: 2,
            borderRadius: 1,
            background: `${colorMap[toast.type]}30`,
            overflow: 'hidden',
          }}>
            <div
              role="progressbar"
              aria-label="Auto-dismiss timer"
              style={{
                height: '100%',
                background: colorMap[toast.type],
                borderRadius: 1,
                animation: toast.exiting ? 'none' : 'toast-progress 3s linear',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
