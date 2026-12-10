/** Gabung class CSS tanpa dependensi eksternal (clsx/tailwind-merge di luar scope §D). */
export function cn(
  ...classes: Array<string | number | false | null | undefined>
): string {
  return classes.filter(Boolean).join(' ')
}
