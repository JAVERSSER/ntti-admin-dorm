/** Narrowest a column can be dragged, in pixels. */
export const MIN_WIDTH = 56;

/** Room kept for each column without a set width (e.g. Name), before the table scrolls instead. */
const FLEX_MIN = "8rem";

/**
 * Minimum width of a fixed-layout table: the set column widths plus room for every other column.
 * Without it a narrow screen squeezes the columns without a width down to nothing, and the
 * set widths push the table past the edge of its box.
 */
export function tableMinWidth(widths: (string | undefined)[]): string {
  const parts = widths.map((w) => w ?? FLEX_MIN);
  return `max(${widths.length * 2 * MIN_WIDTH}px, calc(${parts.join(" + ")}))`;
}
