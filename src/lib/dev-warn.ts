// Switchboard runs in a Vite webview without a Node process global.
export function devWarn(...args: unknown[]) {
  if (import.meta.env.DEV) console.warn(...args);
}
