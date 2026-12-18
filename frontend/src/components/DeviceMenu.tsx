import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { Check, Headphones, Mic, RefreshCw, Video } from 'lucide-react';
import type { DeviceKind, DeviceOption } from '../services/roomCall';

const SECTION: Record<DeviceKind, { title: string; empty: string; icon: ReactNode; tone: string }> = {
  output: {
    title: 'Salida de audio (donde escuchas)',
    empty: 'Este navegador usa la salida de audio del sistema.',
    icon: <Headphones className="size-3.5 shrink-0" aria-hidden="true" />,
    tone: 'text-sky-300',
  },
  audio: {
    title: 'Micrófono',
    empty: 'Activa el micrófono una vez para ver la lista.',
    icon: <Mic className="size-3.5 shrink-0" aria-hidden="true" />,
    tone: 'text-emerald-300',
  },
  video: {
    title: 'Cámara',
    empty: 'Activa la cámara una vez para ver la lista.',
    icon: <Video className="size-3.5 shrink-0" aria-hidden="true" />,
    tone: 'text-indigo-300',
  },
};

const ITEMS = '[role^="menuitem"]:not([aria-disabled="true"])';

/**
 * Menú de dispositivos de la barra de la sala (patrón «menu» de ARIA): flechas para moverse,
 * Inicio y Fin, Esc o Tab para cerrar, y el foco vuelve al botón que lo abrió.
 */
export function DeviceMenu({ label, kinds, devices, selected, onSelect, onRefresh, onClose, returnFocusRef, align = 'start' }: {
  label: string;
  kinds: DeviceKind[];
  devices: Record<DeviceKind, DeviceOption[]>;
  selected: Record<DeviceKind, string>;
  onSelect: (kind: DeviceKind, id: string) => void;
  onRefresh: () => void;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  align?: 'start' | 'end';
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Al abrir, el foco va a la opción marcada (o a la primera).
  useEffect(() => {
    const menu = menuRef.current;
    const checked = menu?.querySelector<HTMLElement>('[aria-checked="true"]');
    (checked ?? menu?.querySelector<HTMLElement>(ITEMS))?.focus();
  }, []);

  // Un clic fuera del menú lo cierra sin mover el foco.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || returnFocusRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [returnFocusRef]);

  const close = () => {
    onClose();
    returnFocusRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => { event.preventDefault(); items[(to + items.length) % items.length]?.focus(); };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') onClose();
  };

  const isChecked = (kind: DeviceKind, option: DeviceOption) => {
    const current = selected[kind];
    if (current && devices[kind].some(item => item.id === current)) return option.id === current;
    // Sin elección, se marca el predeterminado del sistema.
    return option === (devices[kind].find(item => item.id === 'default') ?? devices[kind][0]);
  };

  return (
    <div ref={menuRef} role="menu" aria-label={label} onKeyDown={onKeyDown}
      className={`room-menu ${align === 'end' ? 'room-menu-end' : ''} z-40 max-h-[min(65dvh,26rem)] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-2 text-left text-white shadow-2xl`}>
      {kinds.map((kind, sectionIndex) => {
        const section = SECTION[kind];
        const options = devices[kind];
        const headingId = `${baseId}-${kind}`;
        return (
          <div key={kind} role="group" aria-labelledby={headingId}
            className={sectionIndex > 0 ? 'mt-1.5 border-t border-slate-800 pt-1.5' : ''}>
            <p id={headingId} className={`flex items-center gap-1.5 px-2 py-1.5 text-xs font-bold ${section.tone}`}>
              {section.icon}<span>{section.title}</span>
            </p>
            {options.length === 0 ? (
              <div role="menuitem" aria-disabled="true" className="px-2.5 py-2 text-xs text-slate-300 [text-wrap:pretty]">
                {section.empty}
              </div>
            ) : options.map(option => {
              const checked = isChecked(kind, option);
              return (
                <button key={option.id} type="button" role="menuitemradio" aria-checked={checked} tabIndex={-1}
                  onClick={() => { onSelect(kind, option.id); close(); }}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors cursor-pointer focus-visible:outline-offset-[-3px] ${
                    checked ? 'bg-slate-800 font-semibold text-white' : 'text-slate-200 hover:bg-slate-800'}`}>
                  <span className="min-w-0 truncate">{option.label}</span>
                  {checked && <Check className="size-4 shrink-0 text-emerald-300" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        );
      })}
      <div className="mt-1.5 border-t border-slate-800 pt-1.5">
        <button type="button" role="menuitem" tabIndex={-1} onClick={onRefresh}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-offset-[-3px]">
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          <span>Buscar dispositivos de nuevo</span>
        </button>
      </div>
    </div>
  );
}
