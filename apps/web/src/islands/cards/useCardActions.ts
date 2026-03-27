import { useCallback } from 'react';

/**
 * Hook providing action helpers for card components.
 * Bridges React card buttons to ChatPanel (via CustomEvent) and global utilities.
 */
export function useCardActions() {
  const sendMessage = useCallback((msg: string) => {
    // ChatPanel listens for this event and calls doSend(msg)
    window.dispatchEvent(new CustomEvent('card:send-message', { detail: { message: msg } }));
  }, []);

  /** Submit structured form data from an interactive card. */
  const submitForm = useCallback((cardType: string, formData: Record<string, unknown>) => {
    window.dispatchEvent(new CustomEvent('card:form-submit', {
      detail: { card_type: cardType, form_data: formData },
    }));
  }, []);

  const navigate = useCallback((href: string) => {
    if (href && /^\/[^/]/.test(href)) {
      window.location.href = href;
    }
  }, []);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    (window as any).showToast?.(msg, type);
  }, []);

  return { sendMessage, submitForm, navigate, showToast };
}
