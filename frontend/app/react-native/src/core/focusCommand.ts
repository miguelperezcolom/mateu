/** Where the answer's commands send the user (`UICommand.focus`): the last field named, else nowhere. */
export function focusTargetOf(commands: readonly { type?: string; data?: unknown }[]): string | null {
  let target: string | null = null;
  for (const c of commands) if (c.type === 'Focus' && typeof c.data === 'string' && c.data) target = c.data;
  return target;
}
