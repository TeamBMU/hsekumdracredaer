/**
 * Puts the pieces of text back in reading order: pieces on the same row are
 * joined, rows close together form a block (name + job title, the address,
 * ...), and blocks are read top to bottom, left to right.
 */
import type { TextBox } from "./ocrTextDetection";

interface Piece {
  text: string;
  x0: number;
  x1: number;
  y: number;
  height: number;
}

interface Row {
  pieces: Piece[];
  x0: number;
  x1: number;
  y: number;
  height: number;
}

/** Pieces on one row further apart than this (× text height) are separate columns */
const COLUMN_GAP = 1.6;
/** Rows further apart than this (× text height) belong to separate blocks */
const BLOCK_GAP = 1.9;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

export function layOutText(items: { box: TextBox; text: string }[]): string {
  const read = items.filter((item) => item.text.trim());
  if (!read.length) return "";

  // Undo the tilt of the whole card (longer texts give the truest angle)
  const longest = [...read].sort((a, b) => b.box.width - a.box.width).slice(0, 7);
  const angle = median(longest.map((item) => item.box.angle).filter((a) => Math.abs(a) < Math.PI / 4));
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const pieces: Piece[] = read.map(({ box, text }) => {
    const x = box.cx * cos + box.cy * sin;
    const y = box.cy * cos - box.cx * sin;
    return { text, x0: x - box.width / 2, x1: x + box.width / 2, y, height: box.height };
  });

  // Pieces -> rows
  const rows: Row[] = [];
  for (const piece of [...pieces].sort((a, b) => a.x0 - b.x0)) {
    const row = rows.find((r) => {
      const size = Math.min(r.height, piece.height);
      return (
        Math.abs(r.y - piece.y) < size * 0.4 &&
        Math.max(r.height, piece.height) < size * 2 &&
        piece.x0 - r.x1 < size * COLUMN_GAP
      );
    });
    if (row) {
      row.pieces.push(piece);
      row.x1 = Math.max(row.x1, piece.x1);
      row.y = median(row.pieces.map((p) => p.y));
      row.height = Math.max(row.height, piece.height);
    } else rows.push({ pieces: [piece], x0: piece.x0, x1: piece.x1, y: piece.y, height: piece.height });
  }

  // Rows -> blocks
  const blocks: Row[][] = [];
  for (const row of rows.sort((a, b) => a.y - b.y)) {
    const block = blocks.find((b) => {
      const last = b[b.length - 1];
      const overlap = Math.min(last.x1, row.x1) - Math.max(last.x0, row.x0);
      const size = (last.height + row.height) / 2;
      return row.y - last.y < size * BLOCK_GAP && row.y - last.y > size * 0.3 && overlap > 0;
    });
    if (block) block.push(row);
    else blocks.push([row]);
  }

  const top = (block: Row[]) => block[0].y - block[0].height / 2;
  return blocks
    .sort((a, b) => top(a) - top(b) || a[0].x0 - b[0].x0)
    .map((block) => block.map((row) => row.pieces.map((p) => p.text).join(" ")).join("\n"))
    .join("\n\n");
}
