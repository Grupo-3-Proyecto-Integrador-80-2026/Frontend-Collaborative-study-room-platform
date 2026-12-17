// Distribución de los recuadros de la sala dentro del espacio disponible, al estilo de Google Meet:
// todo cabe sin desplazamiento. Sin presentación, la cuadrícula elige las columnas que dan el recuadro
// más grande. Con presentación, la pantalla compartida ocupa casi todo y los demás pasan a una tira
// de miniaturas (a la derecha en pantallas anchas, abajo en las angostas). Si no caben todos, el
// último espacio muestra «+N» y abre la lista de participantes.

export interface Rect { x: number; y: number; w: number; h: number }

export interface StageLayout {
  /** Un rectángulo por persona, en el mismo orden recibido; `null` si no cabe a la vista. */
  tiles: (Rect | null)[];
  /** Espacio «+N» para quienes no caben. */
  overflow: { rect: Rect; count: number } | null;
  /** Dónde quedó la tira de miniaturas mientras alguien presenta. */
  strip: 'side' | 'bottom' | null;
}

/** Ancho mínimo útil de un recuadro de la cuadrícula: por debajo, se agrupan en «+N». */
export const MIN_TILE_WIDTH = 112;
const MIN_TILE_HEIGHT = 72;
const WIDE = 16 / 9;
const TALL = 3 / 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const stageGap = (width: number) => (width < 640 ? 8 : 12);

interface GridFit { cols: number; rows: number; w: number; h: number }

/** Mejor cuadrícula para `count` recuadros con proporción entre 3:4 y 16:9. */
export function fitGrid(count: number, width: number, height: number, gap: number): GridFit | null {
  let best: GridFit | null = null;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = (height - gap * (rows - 1)) / rows;
    if (cellW <= 0 || cellH <= 0) continue;
    // En escenarios horizontales los recuadros no pasan de 4:3, como en Meet; en verticales pueden llegar a 3:4.
    const ratio = clamp(cellW / cellH, width >= height ? 4 / 3 : TALL, WIDE);
    let w = cellW;
    let h = cellW / ratio;
    if (h > cellH) { h = cellH; w = cellH * ratio; }
    if (!best || w * h > best.w * best.h + 0.5) best = { cols, rows, w, h };
  }
  return best;
}

function placeGrid(count: number, fit: GridFit, width: number, height: number, gap: number): Rect[] {
  const rects: Rect[] = [];
  const totalH = fit.rows * fit.h + (fit.rows - 1) * gap;
  const top = (height - totalH) / 2;
  for (let row = 0; row < fit.rows; row++) {
    const inRow = Math.min(fit.cols, count - row * fit.cols);
    const rowW = inRow * fit.w + (inRow - 1) * gap;
    const left = (width - rowW) / 2;
    for (let col = 0; col < inRow; col++) {
      rects.push({ x: left + col * (fit.w + gap), y: top + row * (fit.h + gap), w: fit.w, h: fit.h });
    }
  }
  return rects;
}

/** Llena una tira de `slots` espacios con las personas; si sobran, el último espacio es «+N». */
function fillStrip(others: number, slots: Rect[]): Pick<StageLayout, 'overflow'> & { shown: Rect[] } {
  if (others <= slots.length) return { shown: slots.slice(0, others), overflow: null };
  const shown = slots.slice(0, slots.length - 1);
  return { shown, overflow: { rect: slots[slots.length - 1], count: others - shown.length } };
}

export function computeStageLayout({ count, presenting, width, height, stripHidden = false }: {
  count: number;
  /** Si es verdadero, la persona en la posición 0 es quien presenta. */
  presenting: boolean;
  width: number;
  height: number;
  stripHidden?: boolean;
}): StageLayout | null {
  if (count === 0 || width <= 0 || height <= 0) return null;
  const gap = stageGap(width);

  if (!presenting) {
    let cells = count;
    let fit = fitGrid(cells, width, height, gap);
    while (cells > 1 && fit && (fit.w < MIN_TILE_WIDTH || fit.h < MIN_TILE_HEIGHT)) {
      cells -= 1;
      fit = fitGrid(cells, width, height, gap);
    }
    if (!fit) return null;
    const rects = placeGrid(cells, fit, width, height, gap);
    if (cells === count) return { tiles: rects, overflow: null, strip: null };
    const shown = rects.slice(0, cells - 1);
    return {
      tiles: Array.from({ length: count }, (_, i) => shown[i] ?? null),
      overflow: { rect: rects[cells - 1], count: count - shown.length },
      strip: null,
    };
  }

  const others = count - 1;
  if (others === 0 || stripHidden) {
    return { tiles: [{ x: 0, y: 0, w: width, h: height }, ...Array<null>(others).fill(null)], overflow: null, strip: null };
  }

  const side = width >= 640 && width >= height * 1.15;
  if (side) {
    const stripW = clamp(width * 0.2, 144, 240);
    // En pantallas bajas (celular horizontal) las miniaturas se achican hasta 56 px para que quepan más.
    const tileH = clamp((height - gap * (others - 1)) / others, Math.min(56, stripW / WIDE), stripW / WIDE);
    const capacity = Math.max(1, Math.floor((height + gap) / (tileH + gap)));
    const used = Math.min(others, capacity);
    const top = (height - (used * tileH + (used - 1) * gap)) / 2;
    const slots = Array.from({ length: used }, (_, i) => ({ x: width - stripW, y: top + i * (tileH + gap), w: stripW, h: tileH }));
    const { shown, overflow } = fillStrip(others, slots);
    return {
      tiles: [{ x: 0, y: 0, w: width - stripW - gap, h: height }, ...Array.from({ length: others }, (_, i) => shown[i] ?? null)],
      overflow,
      strip: 'side',
    };
  }

  // Abajo: miniaturas cuadradas en celular y 16:9 en tabletas.
  const stripH = clamp(height * 0.2, 64, 120);
  const tileW = width < 640 ? stripH : stripH * WIDE;
  const capacity = Math.max(1, Math.floor((width + gap) / (tileW + gap)));
  const used = Math.min(others, capacity);
  const left = (width - (used * tileW + (used - 1) * gap)) / 2;
  const slots = Array.from({ length: used }, (_, i) => ({ x: left + i * (tileW + gap), y: height - stripH, w: tileW, h: stripH }));
  const { shown, overflow } = fillStrip(others, slots);
  return {
    tiles: [{ x: 0, y: 0, w: width, h: height - stripH - gap }, ...Array.from({ length: others }, (_, i) => shown[i] ?? null)],
    overflow,
    strip: 'bottom',
  };
}
