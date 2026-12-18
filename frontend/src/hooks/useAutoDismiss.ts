import { useEffect, useEffectEvent, type RefObject } from 'react';

export const AUTO_DISMISS_MS = 6000;

// Cierra solo un aviso de confirmación después de unos segundos. El temporizador
// depende del texto: un aviso nuevo lo reinicia. `onDismiss` debe ocultar el aviso
// (y mover el foco si estaba dentro, como hace el cierre manual).
// Con `ref`, la cuenta se detiene mientras el puntero o el foco están sobre el aviso
// y empieza de nuevo al salir, para que nadie lo pierda mientras lo lee (WCAG 2.2.1).
export function useAutoDismiss(
  message: string | null | undefined | false,
  onDismiss: () => void,
  { delayMs = AUTO_DISMISS_MS, ref }: { delayMs?: number; ref?: RefObject<HTMLElement | null> } = {},
) {
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (!message) return;
    const element = ref?.current ?? null;
    let timer: number | undefined;
    let hovered = false;
    let focused = Boolean(element?.contains(document.activeElement));
    const schedule = () => {
      window.clearTimeout(timer);
      timer = hovered || focused ? undefined : window.setTimeout(() => dismiss(), delayMs);
    };
    const onEnter = () => { hovered = true; schedule(); };
    const onLeave = () => { hovered = false; schedule(); };
    const onFocusIn = () => { focused = true; schedule(); };
    const onFocusOut = (event: FocusEvent) => {
      focused = Boolean(element?.contains(event.relatedTarget as Node | null));
      schedule();
    };
    element?.addEventListener('pointerenter', onEnter);
    element?.addEventListener('pointerleave', onLeave);
    element?.addEventListener('focusin', onFocusIn);
    element?.addEventListener('focusout', onFocusOut);
    schedule();
    return () => {
      window.clearTimeout(timer);
      element?.removeEventListener('pointerenter', onEnter);
      element?.removeEventListener('pointerleave', onLeave);
      element?.removeEventListener('focusin', onFocusIn);
      element?.removeEventListener('focusout', onFocusOut);
    };
  }, [message, delayMs, ref]);
}
