import { PDFCheckBox, PDFDocument, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFRef, PDFSignature, PDFTextField, PDFButton, type PDFField } from "pdf-lib";
import { geomOf } from "./export";
import { userRectToView } from "./geometry";
import type { FormFieldInfo } from "./types";

/** The fillable fields of a PDF with where their widgets sit on the (upright) pages. Never throws: a PDF without a usable form yields []. */
export function listFormFields(doc: PDFDocument): FormFieldInfo[] {
  let fields: PDFField[];
  try { fields = doc.getForm().getFields(); } catch { return []; }
  const pageOf = new Map<PDFRef, number>();
  doc.getPages().forEach((p, i) => { const a = p.node.Annots(); if (a) for (let k = 0; k < a.size(); k++) { const r = a.get(k); if (r instanceof PDFRef) pageOf.set(r, i); } });
  const pages = doc.getPages();
  const out: FormFieldInfo[] = [];
  for (const f of fields) {
    const kids = f.acroField.Kids(), refs: PDFRef[] = [];
    if (kids) for (let i = 0; i < kids.size(); i++) { const r = kids.get(i); if (r instanceof PDFRef) refs.push(r); } else refs.push(f.ref);
    const widgets = f.acroField.getWidgets();
    const info: FormFieldInfo = { name: f.getName(), type: "text", widgets: [], value: "", readOnly: f.isReadOnly() };
    widgets.forEach((w, i) => {
      const pg = pageOf.get(refs[i]!) ?? (w.P() ? pages.findIndex((p) => p.ref === w.P()) : -1);
      if (pg < 0) return;
      const r = w.getRectangle(), v = userRectToView(geomOf(pages[pg]!), r.x, r.y, r.width, r.height);
      let option: string | undefined;
      if (f instanceof PDFRadioGroup || f instanceof PDFCheckBox) { const on = w.getOnValue(); option = on instanceof PDFName ? on.decodeText() : undefined; }
      info.widgets.push({ page: pg, ...v, option });
    });
    if (!info.widgets.length) continue;
    if (f instanceof PDFTextField) { info.type = "text"; info.value = f.getText() ?? ""; info.multiline = f.isMultiline(); info.maxLength = f.getMaxLength(); }
    else if (f instanceof PDFCheckBox) { info.type = "checkbox"; info.value = f.isChecked(); }
    else if (f instanceof PDFRadioGroup) { info.type = "radio"; info.value = f.getSelected() ?? ""; info.options = f.getOptions(); }
    else if (f instanceof PDFDropdown) { info.type = "dropdown"; info.value = f.getSelected()[0] ?? ""; info.options = f.getOptions(); }
    else if (f instanceof PDFOptionList) { info.type = "list"; info.value = f.getSelected(); info.options = f.getOptions(); }
    else if (f instanceof PDFSignature) info.type = "signature";
    else if (f instanceof PDFButton) info.type = "button";
    out.push(info);
  }
  return out;
}
