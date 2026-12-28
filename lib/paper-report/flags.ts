// Only consume a de-identified aggregate when supplied by the public view.
// This release creates no view, grant, timer, writer or study registration.
export const REPORTS = process.env.NEXT_PUBLIC_AEGIS_PAPER_REPORTS !== "off";
export const PAPER_UI = process.env.NEXT_PUBLIC_AEGIS_PAPER_UI !== "off";
export const SLOT_REPORT = process.env.NEXT_PUBLIC_AEGIS_SLOT_REPORT !== "off";
