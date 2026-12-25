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

/** An address in its final form, as everything that reads it takes it: what comes after `?` is not
 *  touched, and no two slashes go together before it. */
export function finalAddress<T extends string | null | undefined>(address: T): T | string {
  if (!address) return address;
  const query = address.indexOf("?");
  const end = query < 0 ? address.length : query;
  return address.slice(0, end).replace(/\/{2,}/g, "/") + address.slice(end);
}

/** `s` without its leading and trailing slashes. */
export function trimSlashes(s: string): string {
  return trimTrailingSlashes(trimLeadingSlashes(s));
}
