const EVENT = "dlmi-quick-log";

/** Open Quick log and send it a message, from anywhere in the app. */
export const sendToQuickLog = (text: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: text }));

export function onQuickLog(run: (text: string) => void) {
  const on = (e: Event) => run((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}
