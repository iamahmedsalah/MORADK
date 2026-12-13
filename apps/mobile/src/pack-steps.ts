export function packSteps(count: number | undefined, minimum = 1, increment = 1) {
  const valid = count !== undefined && count >= minimum && count <= 10000 && (count - minimum) % increment === 0;
  const next =
    count === undefined || count < minimum
      ? minimum
      : minimum + (Math.floor((count - minimum) / increment) + 1) * increment;
  const previous = count === undefined ? 0 : minimum + (Math.ceil((count - minimum) / increment) - 1) * increment;
  return {
    valid,
    plus: next <= 10000 ? next : undefined,
    minus: previous >= minimum && previous <= 10000 ? previous : undefined,
  };
}
