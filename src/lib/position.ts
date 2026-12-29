// Leave space at either end. A null result asks the caller to re-space a
// group whose adjacent positions are equal or have no float between them.
export function positionBetween(previous: number | null, next: number | null): number | null {
  if (previous === null && next === null) return 1024
  const position = previous === null ? next! - 1024
    : next === null ? previous + 1024 : previous / 2 + next / 2
  return Number.isFinite(position) && (previous === null || previous < position)
    && (next === null || position < next) ? position : null
}
