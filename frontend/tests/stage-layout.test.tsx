import { describe, expect, it } from 'vitest';
import { computeStageLayout, MIN_TILE_WIDTH, type Rect } from '../src/utils/stageLayout';

// Tamaños del área de video en celular, tableta y computador (sin encabezado ni barra de controles).
const SIZES: [string, number, number][] = [
  ['celular 360×640', 336, 450], ['celular 412×915', 388, 700], ['celular horizontal', 820, 170],
  ['tableta vertical', 744, 800], ['tableta horizontal', 1000, 550], ['portátil', 1000, 430], ['computador', 1030, 700],
];

const inside = (r: Rect, width: number, height: number) =>
  r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= width + 0.5 && r.y + r.h <= height + 0.5;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

describe('distribución de la sala sin desplazamiento', () => {
  for (const [name, width, height] of SIZES) {
    for (const presenting of [false, true]) {
      it(`${name}, ${presenting ? 'con' : 'sin'} presentación: todo cabe, sin cruces, y nadie queda fuera de la cuenta`, () => {
        for (let count = 1; count <= 16; count++) {
          const layout = computeStageLayout({ count, presenting, width, height })!;
          const rects = [...layout.tiles.filter((r): r is Rect => r !== null), ...(layout.overflow ? [layout.overflow.rect] : [])];
          for (const r of rects) expect(inside(r, width, height)).toBe(true);
          for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
          const shown = layout.tiles.filter(Boolean).length;
          expect(shown + (layout.overflow?.count ?? 0)).toBe(count);
          if (presenting) expect(layout.tiles[0]).not.toBeNull();
        }
      });
    }
  }

  it('sin presentación, los recuadros no bajan del ancho mínimo: los que no caben pasan a «+N»', () => {
    const layout = computeStageLayout({ count: 16, presenting: false, width: 336, height: 450 })!;
    for (const r of layout.tiles) if (r) expect(r.w).toBeGreaterThanOrEqual(MIN_TILE_WIDTH);
    expect(layout.overflow?.count).toBeGreaterThan(0);
  });

  it('con presentación, la pantalla compartida ocupa la mayor parte y la tira va al lado en pantallas anchas y abajo en angostas', () => {
    const wide = computeStageLayout({ count: 4, presenting: true, width: 1030, height: 700 })!;
    expect(wide.strip).toBe('side');
    expect(wide.tiles[0]!.w * wide.tiles[0]!.h).toBeGreaterThan(0.6 * 1030 * 700);
    const narrow = computeStageLayout({ count: 4, presenting: true, width: 388, height: 700 })!;
    expect(narrow.strip).toBe('bottom');
    expect(narrow.tiles.every(Boolean)).toBe(true);
  });

  it('ocultar los participantes deja la pantalla compartida en todo el espacio', () => {
    const layout = computeStageLayout({ count: 5, presenting: true, width: 1030, height: 700, stripHidden: true })!;
    expect(layout.tiles[0]).toEqual({ x: 0, y: 0, w: 1030, h: 700 });
    expect(layout.tiles.slice(1).every(r => r === null)).toBe(true);
    expect(layout.overflow).toBeNull();
  });

  it('sin medidas (antes de montar) no propone distribución', () => {
    expect(computeStageLayout({ count: 3, presenting: false, width: 0, height: 0 })).toBeNull();
  });
});
