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
