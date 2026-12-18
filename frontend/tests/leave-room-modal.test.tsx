import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LeaveRoomModal } from '../src/components/LeaveRoomModal';

afterEach(() => vi.useRealTimers());

it('sale sola a los 2 minutos, una sola vez, y reinicia la cuenta al volver a abrir', () => {
  vi.useFakeTimers();
  const onLeave = vi.fn();
  const { rerender } = render(<LeaveRoomModal isOpen roomName="Física II" presenting={false} onStay={vi.fn()} onLeave={onLeave} />);
  expect(screen.getByRole('timer')).toHaveTextContent('02:00');

  act(() => { vi.advanceTimersByTime(119_000); });
  expect(screen.getByRole('timer')).toHaveTextContent('00:01');
  expect(onLeave).not.toHaveBeenCalled();

  act(() => { vi.advanceTimersByTime(5_000); });
  expect(onLeave).toHaveBeenCalledTimes(1);

  rerender(<LeaveRoomModal isOpen={false} roomName="Física II" presenting={false} onStay={vi.fn()} onLeave={onLeave} />);
  rerender(<LeaveRoomModal isOpen roomName="Física II" presenting={false} onStay={vi.fn()} onLeave={onLeave} />);
  expect(screen.getByRole('timer')).toHaveTextContent('02:00');
});

it('avisa que la presentación se detendrá si está compartiendo pantalla', () => {
  render(<LeaveRoomModal isOpen roomName="Física II" presenting onStay={vi.fn()} onLeave={vi.fn()} />);
  expect(screen.getByText(/Al salir se detendrá la presentación/)).toBeInTheDocument();
});

it('el lector anuncia al abrir que la salida es automática y avisa cuando quedan 30 segundos (WCAG 2.2.1)', () => {
  vi.useFakeTimers();
  render(<LeaveRoomModal isOpen roomName="Física II" presenting onStay={vi.fn()} onLeave={vi.fn()} />);
  const dialog = screen.getByRole('alertdialog', { name: '¿Salir de la sala?' });
  expect(dialog).toHaveAccessibleDescription(/Física II.*Se cerrará tu conexión.*en 2 minutos, saldrás automáticamente.*se detendrá la presentación/);
  const warning = screen.getByRole('status');
  expect(warning).toBeEmptyDOMElement();

  act(() => { vi.advanceTimersByTime(89_000); });
  expect(warning).toBeEmptyDOMElement();
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(warning).toHaveTextContent('Quedan 30 segundos para salir automáticamente de la sala.');
});
