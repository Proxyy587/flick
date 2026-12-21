import { Registry } from "@flick/core";
import { withExamples } from "./examples-data";
import { developerTools } from "./developer";
import { textTools } from "./text";
import { securityTools } from "./security";
import { utilityTools } from "./utilities";
import { pdfTools } from "./pdf";
import { fileTools } from "./files";
import { imageTools } from "./image";
import { imagesATools } from "./more/images-a";
import { imagesBTools } from "./more/images-b";
import { pdfATools } from "./more/pdf-a";
import { pdfBTools } from "./more/pdf-b";
import { longtailTools } from "./more/longtail";
import { tranche1Tools } from "./more/tranche1";
import { dailyTools } from "./more/daily";
import { dataMoreTools } from "./more/data";
import { devATools } from "./more/dev-a";
import { devBTools } from "./more/dev-b";
import { textMoreTools } from "./more/text";
import { designMoreTools } from "./more/design";
import { filesBusinessTools } from "./more/files-business";
import { utilitiesATools } from "./more/utilities-a";
import { utilitiesBTools } from "./more/utilities-b";
import { socialTools } from "./more/social";
import { securityMoreTools } from "./more/security";
import { mediaATools } from "./more/media-a";
import { mediaBTools } from "./more/media-b";
import { studioTools } from "./more/studio";
import { pdfQpdfTools } from "./more/pdf-qpdf";

export * from "./util";
export { zipOutputs, uniqueName } from "./files";
export { BACKDROPS } from "./image";
export const allTools = [...developerTools, ...textTools, ...securityTools, ...utilityTools, ...pdfTools, ...fileTools, ...imageTools,
  ...imagesATools, ...imagesBTools, ...pdfATools, ...pdfBTools, ...dataMoreTools, ...devATools, ...devBTools, ...textMoreTools, ...designMoreTools, ...filesBusinessTools,
  ...utilitiesATools, ...utilitiesBTools, ...socialTools, ...securityMoreTools, ...mediaATools, ...mediaBTools, ...studioTools, ...pdfQpdfTools, ...longtailTools, ...dailyTools, ...tranche1Tools];
export const registry = new Registry().register(...withExamples(allTools));
export { exampleFile, SAMPLE_CSV, SAMPLE_JSON, SAMPLE_TEXT } from "./example-files";
