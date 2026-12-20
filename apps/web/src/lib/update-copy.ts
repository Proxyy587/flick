import { BRAND } from "./brand";

export interface UpdateInfo { version: string; current: string; big: boolean; notes?: string | null }
/** Pure: what the popup says. Big updates get a dialog, small ones a banner. */
export const updateCopy = (u: UpdateInfo) => u.big
  ? { title: `${BRAND.name} ${u.version} is a big update`, body: `You have ${u.current}. This one changes a lot, so we are asking first. ${BRAND.name} will restart to finish.`, cta: "Update now" }
  : { title: `${BRAND.name} ${u.version} is ready`, body: `A small update from ${u.current}. It only takes a moment.`, cta: "Update and restart" };

