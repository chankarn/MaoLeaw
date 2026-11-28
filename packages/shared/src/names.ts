// Display helpers for member names.

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The LINE display name to show after the in-app name — null when it adds nothing
 * (same name, guest without LINE, or missing).
 */
export function lineNameHint(
  name: string,
  lineDisplayName: string | null | undefined,
  isGuest = false,
): string | null {
  if (isGuest || !lineDisplayName?.trim()) return null;
  return norm(name) === norm(lineDisplayName) ? null : lineDisplayName.trim();
}
