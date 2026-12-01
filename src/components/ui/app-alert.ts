import type { ReactNode } from 'react';
import type { AlertButton, AlertOptions } from 'react-native';

type AppAlertOptions = AlertOptions & { icon?: ReactNode };
type Notice = { id: number; title: string; message: string; buttons: AlertButton[]; options?: AppAlertOptions };
let nextId = 0;
let queue: Notice[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
export const alertStore = {
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  snapshot: () => queue[0] ?? null,
  dismiss(id: number) { if (queue[0]?.id === id) { queue = queue.slice(1); emit(); } },
};
/** Shared Figma alert/confirm presentation, with the native Alert call signature. */
export const AppAlert = {
  alert(title: string, message = '', buttons?: AlertButton[], options?: AppAlertOptions) {
    queue = [...queue, { id: ++nextId, title, message, buttons: buttons?.length ? buttons : [{ text: '확인' }], options }];
    emit();
  },
};
