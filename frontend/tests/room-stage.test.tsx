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

const person = (uid: string, displayName: string, audioEnabled = false, videoEnabled = false) =>
  ({ uid, displayName, username: uid, avatarUrl: null, audioEnabled, videoEnabled });

it('nombra cada recuadro con la persona y el estado de sus dispositivos', () => {
  render(<RoomStage people={[person('a', 'Ana Ruiz', true, true), person('b', 'Luis Rey')]} uid="b" ownerId="a" connected unavailable={false} />);
  const [ana, luis] = screen.getAllByRole('listitem');
  expect(within(ana).getByText('Video de Ana Ruiz, anfitrión, micrófono activo, cámara activa')).toBeInTheDocument();
  expect(within(luis).getByText('Video de Luis Rey (tú), micrófono apagado, cámara apagada')).toBeInTheDocument();
});

it('anuncia por nombre quién entra y quién sale, sin anunciar la lista inicial ni la reconexión', () => {
  const ana = person('a', 'Ana Ruiz'), luis = person('b', 'Luis Rey'), luz = person('c', 'Luz Díaz');
  const stage = (people: ReturnType<typeof person>[]) => <RoomStage people={people} uid="a" ownerId="a" connected unavailable={false} />;
  const { rerender } = render(stage([]));
  const live = () => screen.getAllByRole('status').find(node => node.getAttribute('aria-live') === 'polite')!;
  rerender(stage([ana, luis]));
  expect(live()).toHaveTextContent(/^$/);
  rerender(stage([ana, luis, luz]));
  expect(live()).toHaveTextContent('Luz Díaz entró a la sala.');
  rerender(stage([ana, luz]));
  expect(live()).toHaveTextContent('Luis Rey salió de la sala.');
  rerender(stage([]));
  rerender(stage([ana, luz]));
  expect(live()).toHaveTextContent('Luis Rey salió de la sala.');
});

it('muestra desde el inicio el estado silenciado al entrar tarde y anuncia cambios remotos sin anunciar los propios', () => {
  const ana = person('a', 'Ana Ruiz', true, true);
  const luis = person('b', 'Luis Rey', false, false);
  const stage = (people: ReturnType<typeof person>[]) => <RoomStage people={people} uid="a" ownerId="a" connected unavailable={false} />;
  const { rerender } = render(stage([ana, luis]));

  const [, luisTile] = screen.getAllByRole('listitem');
  expect(within(luisTile).getByText('Mic off')).toBeVisible();
  expect(within(luisTile).getByText('Sin cám')).toBeVisible();

  const mediaLive = () => screen.getAllByRole('status').filter(node => node.getAttribute('aria-live') === 'polite')[1]!;
  expect(mediaLive()).toHaveTextContent(/^$/);

  rerender(stage([{ ...ana, audioEnabled: false }, { ...luis, audioEnabled: true, videoEnabled: true }]));
  expect(mediaLive()).toHaveTextContent('Luis Rey activó su micrófono. Luis Rey activó su cámara.');

  rerender(stage([{ ...ana, audioEnabled: false }, { ...luis, audioEnabled: false, videoEnabled: false }]));
  expect(mediaLive()).toHaveTextContent('Luis Rey silenció su micrófono. Luis Rey apagó su cámara.');
});