/** Thai fiscal year (B.E.) of a date: it starts on 1 October, so Oct 2026 is already 2570. */
export const fiscalYear = (d: Date): number => d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0);

/** D24: proposals are for the budget round after the current fiscal year. */
export const nextFiscalYear = (d: Date = new Date()): number => fiscalYear(d) + 1;
