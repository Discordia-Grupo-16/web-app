/** The longest reason community accepts, in code points and without the edge spaces. */
export const REPORT_REASON_MAX = 500;

/**
 * The reason's length as community counts it: in code points (an emoji is
 * one, not two UTF-16 units) and without the edge spaces, which are not stored.
 */
export const reportReasonLength = (raw: string): number => [...raw.trim()].length;
