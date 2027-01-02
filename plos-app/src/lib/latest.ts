/**
 * For answers that can arrive out of order: call it before each request, and use the
 * answer only if the returned check still says it is the latest one.
 */
export function latestOnly(): () => () => boolean {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
}
