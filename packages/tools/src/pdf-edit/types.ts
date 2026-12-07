/** Data model of the visual PDF editor. Pure data: the browser UI edits it, `exportPdf` turns it into a PDF.
 *  Coordinates are PDF points in the page's own upright view (origin top-left, y down) BEFORE any extra rotation the user adds. */
export type FontFamily = "sans" | "serif" | "mono";
export type Align = "left" | "center" | "right";

interface Base { id: string; page: string }
export interface TextAnnot extends Base { kind: "text"; x: number; y: number; w: number; text: string; font: FontFamily; bold: boolean; italic: boolean; size: number; color: string; align: Align; underline?: boolean; opacity?: number }
/** A box that hides what is under it. With `redact` the page is turned into a picture with the box burned in, so the hidden content is really gone. */
export interface CoverAnnot extends Base { kind: "cover"; x: number; y: number; w: number; h: number; color: string; redact?: boolean }
export interface ShapeAnnot extends Base { kind: "rect" | "ellipse"; x: number; y: number; w: number; h: number; stroke: string | null; fill: string | null; width: number; opacity: number }
export interface LineAnnot extends Base { kind: "line"; x1: number; y1: number; x2: number; y2: number; color: string; width: number; arrow: boolean; opacity: number }
export interface InkAnnot extends Base { kind: "ink"; points: [number, number][]; color: string; width: number; opacity: number }
export interface MarkAnnot extends Base { kind: "highlight" | "underline" | "strike"; x: number; y: number; w: number; h: number; color: string }
/** A raster picture (a placed image, a signature, or text drawn with a font the PDF standard fonts lack). */
export interface ImageAnnot extends Base { kind: "image"; x: number; y: number; w: number; h: number; data: Uint8Array; mime: "image/png" | "image/jpeg"; opacity?: number }
export type Annot = TextAnnot | CoverAnnot | ShapeAnnot | LineAnnot | InkAnnot | MarkAnnot | ImageAnnot;
export type AnnotKind = Annot["kind"];

export interface PageSpec {
  id: string;
  /** Which loaded PDF and which of its pages (0-based); null for a blank page. */
  src: { doc: number; page: number } | null;
  /** Extra clockwise rotation in degrees (0, 90, 180, 270) on top of the page's own. */
  rotate: number;
  /** Size of a blank page, in points. */
  blank?: { w: number; h: number };
}

export type FieldValue = string | boolean | string[];
export interface EditDoc { pages: PageSpec[]; annots: Annot[]; fields: Record<string, FieldValue>; flatten: boolean }

export interface FormFieldInfo {
  name: string;
  type: "text" | "checkbox" | "radio" | "dropdown" | "list" | "button" | "signature";
  /** Where the widget(s) sit, in the page's upright view (y down). */
  widgets: { page: number; x: number; y: number; w: number; h: number; option?: string }[];
  value: FieldValue;
  options?: string[];
  multiline?: boolean;
  readOnly?: boolean;
  maxLength?: number;
}

export const ROTATIONS = [0, 90, 180, 270] as const;
export const normRot = (d: number) => ((Math.round(d / 90) * 90) % 360 + 360) % 360;
