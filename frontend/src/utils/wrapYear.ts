import { isMockMode } from "./mockData";

/** Year the bundled mock dataset covers (mockData.ts). */
export const MOCK_WRAP_YEAR = 2025;

/**
 * Which year "Wrapped" covers on a given date. Wrap season opens in
 * November: from Nov 1 the current year is wrapped (it's nearly done and
 * people want it before New Year); Jan–Oct still show last year's complete
 * story rather than a half-empty current one.
 */
export const wrapYearFor = (d: Date = new Date()): number =>
  d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1;

/** The wrap year for this session — mock mode always shows the mock year. */
export const currentWrapYear = (): number => (isMockMode() ? MOCK_WRAP_YEAR : wrapYearFor());
