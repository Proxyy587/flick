import { ToolError, type ToolDefinition } from "@gizmobit/core";
import { defineTool } from "../util";

/** Full-screen editors. They have their own page in the app; `run` only explains that. */
const latexEditor = defineTool({
  id: "latex-editor", name: "LaTeX Editor", description: "Write LaTeX with a live PDF preview, like Overleaf. Projects, templates, bibliography.", category: "pdf", alsoIn: ["text", "developer"],
  keywords: ["latex", "tex", "overleaf", "pdflatex", "xelatex", "lualatex", "bibtex", "beamer", "thesis", "math", "paper", "compile latex"],
  accepts: { text: true }, options: [], processing: "local", needsBrowser: true, studio: true,
  async run() { throw new ToolError("The LaTeX editor is a full editor with its own page. Open it from the Tools list."); },
});
export const studioTools: ToolDefinition[] = [latexEditor];
