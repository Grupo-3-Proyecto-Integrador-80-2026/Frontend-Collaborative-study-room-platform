import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { RoomStage } from '../src/components/RoomStage';

it('actualiza las tarjetas al entrar y salir sin inventar participantes ni dispositivos', () => {
  const people = ['Ana Ruiz', 'Luis Rey', 'Luz Díaz', 'Eva Paz', 'Teo Sol'].map((displayName, i) => ({
    uid: String(i), displayName, username: `user${i}`, avatarUrl: null, audioEnabled: i === 0, videoEnabled: i === 1,
  }));
  const stage = (count: number) => <RoomStage people={people.slice(0, count)} uid="0" ownerId="0" connected unavailable={false} />;
  const { rerender } = render(stage(1));
  expect(screen.getByText(/Solo estás tú/)).toBeVisible();
  for (const count of [2, 4, 5, 3, 1]) {
    rerender(stage(count));
    const tiles = screen.getAllByRole('listitem');
    expect(tiles).toHaveLength(count);
    expect(within(tiles[0]).getByText('Ana Ruiz (tú)')).toBeVisible();
    expect(within(tiles[0]).getByText('Sin cám')).toBeVisible();
    if (count > 1) expect(within(tiles[1]).getByText('Cámara activa')).toBeVisible();
  }
});
