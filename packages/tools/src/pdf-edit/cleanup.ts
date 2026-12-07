import { PDFArray, PDFDict, PDFDocument, PDFRef, PDFStream, type PDFObject } from "pdf-lib";

/** Deletes every object the document no longer reaches from its catalog / info / trailer. pdf-lib keeps removed pages (and everything on them) in the file otherwise,
 *  which would leave "deleted" text recoverable. Returns how many objects were dropped. */
export function dropUnreachable(doc: PDFDocument): number {
  const ctx = doc.context, seen = new Set<PDFRef>(), stack: PDFObject[] = [];
  const push = (o: PDFObject | undefined) => { if (o) stack.push(o); };
  push(ctx.trailerInfo.Root); push(ctx.trailerInfo.Info); push(ctx.trailerInfo.Encrypt); push(ctx.trailerInfo.ID);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) { if (seen.has(o)) continue; seen.add(o); push(ctx.lookup(o)); }
    else if (o instanceof PDFStream) stack.push(o.dict);
    else if (o instanceof PDFDict) for (const v of o.values()) stack.push(v);
    else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) stack.push(o.get(i));
  }
  let dropped = 0;
  for (const [ref] of [...ctx.enumerateIndirectObjects()]) if (!seen.has(ref)) { ctx.delete(ref); dropped++; }
  return dropped;
}
