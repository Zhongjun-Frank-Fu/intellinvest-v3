import { atom } from 'nanostores';

export interface Notification {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  timestamp: number;
}

export const $notifications = atom<Notification[]>([]);

let nextId = 0;

export function addNotification(
  type: Notification['type'],
  message: string,
  durationMs = 5000,
): void {
  const id = `notif-${++nextId}`;
  const notification: Notification = { id, type, message, timestamp: Date.now() };

  $notifications.set([...$notifications.get(), notification]);

  if (durationMs > 0) {
    setTimeout(() => removeNotification(id), durationMs);
  }
}

export function removeNotification(id: string): void {
  $notifications.set($notifications.get().filter((n) => n.id !== id));
}
