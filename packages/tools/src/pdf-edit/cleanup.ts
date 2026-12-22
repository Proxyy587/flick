import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNull, PDFRef, PDFStream, type PDFObject } from "pdf-lib";

/** Deletes every object the document no longer reaches from its catalog / info / trailer. pdf-lib keeps removed pages (and everything on them) in the file otherwise,
 *  which would leave "deleted" text recoverable. Returns how many objects were dropped. */
export function dropUnreachable(doc: PDFDocument): number {
  const ctx = doc.context, seen = new Set<PDFRef>(), stack: PDFObject[] = [];
  const push = (o: PDFObject | undefined) => { if (o) stack.push(o); };
  // A link or form widget on a kept page can still point at a removed page (or at a second copy of a page that copyPages made to satisfy the link).
  // Those would keep the removed page's text in the file, so any page object that is not in the page tree is blanked first.
  const live = new Set(doc.getPages().map((p) => p.ref));
  for (const [ref, obj] of [...ctx.enumerateIndirectObjects()]) if (obj instanceof PDFDict && obj.get(PDFName.of("Type")) === PDFName.of("Page") && !live.has(ref)) ctx.assign(ref, PDFNull);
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
