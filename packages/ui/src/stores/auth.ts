import { atom, computed } from 'nanostores';
import type { User } from '@intellinvest/contracts';

export const $currentUser = atom<User | null>(null);
export const $isAuthenticated = computed($currentUser, (u) => u !== null);
export const $token = atom<string | null>(null);

export function setAuth(user: User, token: string): void {
  $currentUser.set(user);
  $token.set(token);
  if (typeof window !== 'undefined') {
    localStorage.setItem('intellinvest_token', token);
  }
}

export function clearAuth(): void {
  $currentUser.set(null);
  $token.set(null);
  if (typeof window !== 'undefined') {
    localStorage.removeItem('intellinvest_token');
  }
}

export function restoreAuth(): void {
  if (typeof window === 'undefined') return;
  const token = localStorage.getItem('intellinvest_token');
  if (token) {
    $token.set(token);
  }
}
