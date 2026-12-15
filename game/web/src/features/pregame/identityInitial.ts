/** A neutral identity marker derived from the displayed name. */
export function identityInitial(name: string): string {
  return (Array.from(name.trim())[0] || '?').toLocaleUpperCase('vi-VN');
}
