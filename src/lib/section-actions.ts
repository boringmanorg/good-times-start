import { getSettings, saveSettings } from "./db";
import { withSections, type SectionWindow } from "./section-hours";

/** Open or close sections by hand, on every device. */
export async function setSectionsOpen(categories: string[], open: boolean, by: string): Promise<void> {
  const settings = await getSettings();
  await saveSettings({ ...settings, sectionOverride: withSections(settings, categories, open, by, Date.now()) });
}

/** Save one set of timings for these sections (none = always open). The new timings apply at once. */
export async function setSectionHours(categories: string[], windows: SectionWindow[]): Promise<void> {
  const settings = await getSettings();
  const sectionHours = { ...settings.sectionHours }, sectionOverride = { ...settings.sectionOverride };
  for (const c of categories) { delete sectionOverride[c]; if (windows.length) sectionHours[c] = windows; else delete sectionHours[c]; }
  await saveSettings({ ...settings, sectionHours, sectionOverride });
}
