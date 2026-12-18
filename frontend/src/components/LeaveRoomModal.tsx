import { useEffect, useRef, useState } from 'react';
import { Clock, LogOut, MonitorOff } from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';

/** Si la persona no elige, sale sola a los 2 minutos (la salida ya la pidió ella). */
export const AUTO_LEAVE_SECONDS = 120;
/** Cuántos segundos antes del final se avisa al lector de pantalla. */
const WARN_SECONDS = 30;

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function LeaveRoomModal({ isOpen, roomName, presenting, onStay, onLeave }: {
  isOpen: boolean;
  roomName: string;
  /** Está compartiendo pantalla: al salir se detiene la presentación. */
  presenting: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const stayRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      isOpen={isOpen}
      onClose={onStay}
      role="alertdialog"
      titleId="leave-room-title"
      title="¿Salir de la sala?"
      descriptionId="leave-room-subtitle"
      description={<p className="text-slate-600">{roomName}</p>}
      // Al abrir, el lector lee también qué pasa al salir y que la salida es automática (WCAG 2.2.1).
      describedBy={`leave-room-effect leave-room-auto${presenting ? ' leave-room-presenting' : ''}`}
      icon={
        <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0" aria-hidden="true">
          <LogOut className="w-5 h-5" />
        </div>
      }
      closeLabel="Cerrar ventana de salir de la sala"
      initialFocusRef={stayRef}
    >
      {/* Se monta al abrir: la cuenta empieza de nuevo cada vez. */}
      {isOpen && <Countdown onTimeout={onLeave} />}
      {presenting && (
        <p id="leave-room-presenting" className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900 [text-wrap:pretty]">
          <MonitorOff className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
          Estás compartiendo tu pantalla. Al salir se detendrá la presentación para los demás.
        </p>
      )}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 mt-5 pt-4 border-t border-slate-200">
        <Button ref={stayRef} variant="outline" onClick={onStay}>
          Seguir en la sala
        </Button>
        <Button variant="danger" icon={<LogOut className="w-4 h-4" aria-hidden="true" />} onClick={onLeave}>
          Salir ahora
        </Button>
      </div>
    </Modal>
  );
}

function Countdown({ onTimeout }: { onTimeout: () => void }) {
  // Se calcula contra la hora de cierre para no atrasarse si el navegador frena los temporizadores.
  const [deadline] = useState(() => Date.now() + AUTO_LEAVE_SECONDS * 1000);
  const [left, setLeft] = useState(AUTO_LEAVE_SECONDS);
  const timeoutRef = useRef(onTimeout);
  useEffect(() => { timeoutRef.current = onTimeout; });

  useEffect(() => {
    let done = false;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0 && !done) {
        done = true;
        window.clearInterval(timer);
        timeoutRef.current();
      }
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  return (
    <>
      <p id="leave-room-effect" className="text-sm text-slate-600 leading-relaxed [text-wrap:pretty]">
        Se cerrará tu conexión de audio y video en esta sesión. Podrás volver a entrar cuando quieras desde tu Panel o con el ID de la sala.
      </p>
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <Clock className="size-4 shrink-0 text-rose-600" aria-hidden="true" />
            Salida automática si no confirmas
          </span>
          {/* role="timer" no se anuncia cada segundo; el texto de abajo ya explica el plazo. */}
          <span role="timer" aria-label={`Tiempo restante: ${clock(left)}`} className="shrink-0 font-mono text-sm font-bold tabular-nums text-rose-700">
            {clock(left)}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div className="h-full rounded-full bg-rose-600 transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
            style={{ width: `${(left / AUTO_LEAVE_SECONDS) * 100}%` }} />
        </div>
        <p id="leave-room-auto" className="mt-2 text-xs text-slate-600 [text-wrap:pretty]">
          Si no eliges una opción en 2 minutos, saldrás automáticamente de la sala.
        </p>
      </div>
      {/* Aviso hablado antes de que se acabe el tiempo, sin mover el foco. */}
      <p role="status" className="sr-only">
        {left > 0 && left <= WARN_SECONDS ? `Quedan ${WARN_SECONDS} segundos para salir automáticamente de la sala.` : ''}
      </p>
    </>
  );
}
