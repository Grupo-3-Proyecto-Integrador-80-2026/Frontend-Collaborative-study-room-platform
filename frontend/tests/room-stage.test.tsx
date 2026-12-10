import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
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

it('destaca al presentador en primer lugar y anuncia inicio y fin de presentación', () => {
  const ana = person('a', 'Ana Ruiz', true, false);
  const luis = person('b', 'Luis Rey', true, true);
  const { rerender } = render(<RoomStage people={[ana, luis]} uid="a" ownerId="a" presenterUid={null} connected unavailable={false} />);
  rerender(<RoomStage people={[ana, luis]} uid="a" ownerId="a" presenterUid="b" connected unavailable={false} />);

  const tiles = screen.getAllByRole('listitem');
  expect(tiles[0]).toHaveAttribute('data-presenter', 'true');
  expect(within(tiles[0]).getByText('Luis Rey')).toBeInTheDocument();
  expect(screen.getByText('Luis Rey está presentando')).toBeInTheDocument();

  const presenterLive = screen.getAllByRole('status').filter(n => n.getAttribute('aria-live') === 'polite')[2]!;
  expect(presenterLive).toHaveTextContent('Luis Rey está presentando su pantalla.');

  rerender(<RoomStage people={[ana, luis]} uid="a" ownerId="a" presenterUid={null} connected unavailable={false} />);
  expect(presenterLive).toHaveTextContent('Luis Rey dejó de presentar su pantalla.');
});

it('muestra la tarjeta de permisos denegados con botones para reintentar o continuar sin medios', () => {
  const retry = vi.fn();
  const dismiss = vi.fn();
  render(
    <RoomStage
      people={[person('a', 'Ana Ruiz')]}
      uid="a"
      ownerId="a"
      connected
      unavailable={false}
      permissionDenied="video"
      onRetryPermission={retry}
      onDismissPermission={dismiss}
    />
  );

  expect(screen.getByRole('heading', { name: 'Permisos de cámara o micrófono denegados' })).toBeInTheDocument();
  screen.getByRole('button', { name: 'Volver a solicitar permisos' }).click();
  expect(retry).toHaveBeenCalledOnce();
  screen.getByRole('button', { name: 'Continuar sin cámara ni micrófono' }).click();
  expect(dismiss).toHaveBeenCalledOnce();
});