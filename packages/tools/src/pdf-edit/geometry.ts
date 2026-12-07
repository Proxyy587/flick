/** Maps between the editor's upright "view" space (points, origin top-left, y down) and a PDF page's user space.
 *  A page is described by its crop box and its own /Rotate; the editor's extra rotation is applied at the very end. */
export interface PageGeom { x0: number; y0: number; w: number; h: number; rot: number }

/** Size of the upright view of the page. */
export const viewSize = (g: PageGeom) => (g.rot === 90 || g.rot === 270 ? { w: g.h, h: g.w } : { w: g.w, h: g.h });

/** PDF matrix [a b c d e f] taking view-up coordinates (origin bottom-left of the upright view, y up) to user space. */
export function viewMatrix(g: PageGeom): [number, number, number, number, number, number] {
  const { x0, y0, w: W, h: H } = g;
  switch (g.rot) {
    case 90: return [0, 1, -1, 0, W + x0, y0];
    case 180: return [-1, 0, 0, -1, W + x0, H + y0];
    case 270: return [0, -1, 1, 0, x0, H + y0];
    default: return [1, 0, 0, 1, x0, y0];
  }
}

/** A user-space point to view space (y down). */
export function userToView(g: PageGeom, ux: number, uy: number): [number, number] {
  const px = ux - g.x0, py = uy - g.y0, { w: W, h: H } = g;
  let X: number, Y: number;
  switch (g.rot) {
    case 90: X = py; Y = W - px; break;
    case 180: X = W - px; Y = H - py; break;
    case 270: X = H - py; Y = px; break;
    default: X = px; Y = py;
  }
  return [X, viewSize(g).h - Y];
}
export function userRectToView(g: PageGeom, x: number, y: number, w: number, h: number) {
  const a = userToView(g, x, y), b = userToView(g, x + w, y + h);
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}
