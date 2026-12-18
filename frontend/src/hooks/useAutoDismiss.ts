import { useEffect, useEffectEvent } from 'react';

export const AUTO_DISMISS_MS = 6000;

// Cierra solo un aviso de confirmación después de unos segundos. El temporizador
// depende del texto: un aviso nuevo lo reinicia. `onDismiss` debe ocultar el aviso
// (y mover el foco si estaba dentro, como hace el cierre manual).
export function useAutoDismiss(message: string | null | undefined | false, onDismiss: () => void, delayMs = AUTO_DISMISS_MS) {
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismiss(), delayMs);
    return () => window.clearTimeout(timer);
  }, [message, delayMs]);
}
