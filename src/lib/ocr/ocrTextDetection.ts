/**
 * "Where is the text?" - turns PaddleOCR's text map (how likely each pixel is
 * part of some text) into one box per piece of text. Boxes may be tilted.
 */

/** A text box: centre, size along / across the text, and tilt in radians */
export interface TextBox {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

/** A photo as plain pixels (same shape as the browser's ImageData) */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Longest side of the copy of the photo the detection model looks at */
export const DETECTION_SIZE = 960;

/** Pixel counts as text above this */
const PIXEL_THRESHOLD = 0.3;
/** A whole box is kept above this average */
const BOX_THRESHOLD = 0.55;
/** The model marks only the core of the letters: grow the box by this much */
const GROW_RATIO = 1.5;
/** Boxes flatter than this (map pixels) are noise */
const MIN_BOX_SIZE = 3;

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** Size of the model's input: longest side DETECTION_SIZE, both sides multiples of 32 */
export function detectionInputSize({ width, height }: { width: number; height: number }) {
  const scale = DETECTION_SIZE / Math.max(width, height);
  const snap = (value: number) => Math.max(32, Math.round((value * scale) / 32) * 32);
  return { width: snap(width), height: snap(height) };
}

/** Pixels -> the numbers the detection model expects (blue, green, red planes) */
export function detectionInput(image: Pixels): Float32Array {
  const { data, width, height } = image;
  const size = width * height;
  const out = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    for (let channel = 0; channel < 3; channel++) {
      const value = data[i * 4 + 2 - channel] / 255;
      out[channel * size + i] = (value - MEAN[channel]) / STD[channel];
    }
  }
  return out;
}

type XY = [number, number];

function convexHull(points: XY[]): XY[] {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: XY[]) => {
    const hull: XY[] = [];
    for (const point of list) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) hull.pop();
      hull.push(point);
    }
    hull.pop();
    return hull;
  };
  return [...half(points), ...half([...points].reverse())];
}

/** Smallest rectangle (at any tilt) around the points */
function smallestRectangle(points: XY[]): TextBox | null {
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  let best: TextBox | null = null;
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i];
    const [bx, by] = hull[(i + 1) % hull.length];
    const angle = Math.atan2(by - ay, bx - ax);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of hull) {
      const u = x * cos + y * sin;
      const v = y * cos - x * sin;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const width = maxU - minU + 1;
    const height = maxV - minV + 1;
    if (best && width * height >= best.width * best.height) continue;
    const u = (minU + maxU) / 2;
    const v = (minV + maxV) / 2;
    best = { cx: u * cos - v * sin, cy: u * sin + v * cos, width, height, angle };
  }
  return best && layAlongText(best);
}

/** Turn the box so its width runs along the text, and the text is never upside down */
function layAlongText(box: TextBox): TextBox {
  let { width, height, angle } = box;
  const quarter = Math.PI / 2;
  const turn = () => {
    [width, height] = [height, width];
    angle += quarter;
  };
  // bring the tilt into -45..45 degrees
  while (angle > Math.PI / 4) { turn(); angle -= Math.PI; }
  while (angle <= -Math.PI / 4) turn();
  // clearly taller than wide = text running up or down the card
  if (height > width * 1.5) {
    turn();
    angle -= Math.PI; // read bottom-to-top, the usual way on cards
  }
  return { ...box, width, height, angle };
}

/**
 * Text map -> boxes, in pixels of the original photo.
 * `scaleX` / `scaleY` = photo size divided by map size.
 */
export function findTextBoxes(
  map: Float32Array,
  width: number,
  height: number,
  scaleX: number,
  scaleY: number,
): TextBox[] {
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const boxes: TextBox[] = [];

  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] <= PIXEL_THRESHOLD) continue;

    // collect one connected patch of text pixels
    const outline: XY[] = [];
    let sum = 0;
    let count = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop()!;
      const x = at % width;
      const y = (at - x) / width;
      sum += map[at];
      count++;
      let edge = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) { edge = true; continue; }
          const next = ny * width + nx;
          if (map[next] <= PIXEL_THRESHOLD) { edge = true; continue; }
          if (!seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
      if (edge) outline.push([x, y]);
    }

    if (sum / count < BOX_THRESHOLD) continue;
    // to photo pixels first, so tilt is right even if the two scales differ
    const box = smallestRectangle(outline.map(([x, y]) => [(x + 0.5) * scaleX, (y + 0.5) * scaleY]));
    if (!box || Math.min(box.width, box.height) < MIN_BOX_SIZE * Math.min(scaleX, scaleY)) continue;

    const grow = (box.width * box.height * GROW_RATIO) / (2 * (box.width + box.height));
    boxes.push({ ...box, width: box.width + grow * 2, height: box.height + grow * 2 });
  }
  return boxes;
}
