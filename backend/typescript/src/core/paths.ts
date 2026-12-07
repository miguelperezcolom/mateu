// Slash trimming without regular expressions: `/\/+$/` backtracks quadratically on a long run of
// slashes that is not at the end (CodeQL js/polynomial-redos), and routes come from the request.

/** `s` without its leading slashes. */
export function trimLeadingSlashes(s: string): string {
  let start = 0;
  while (start < s.length && s.charCodeAt(start) === 47) start++;
  return s.slice(start);
}

/** `s` without its trailing slashes. */
export function trimTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 47) end--;
  return s.slice(0, end);
}

/** `s` without its leading and trailing slashes. */
export function trimSlashes(s: string): string {
  return trimTrailingSlashes(trimLeadingSlashes(s));
}
