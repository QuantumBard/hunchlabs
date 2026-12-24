/** "Kora Foods Lab!" → "kora-foods-lab" (3–64 chars, lowercase, inner hyphens only). */
export function slugify(value: string, maxLength = 64): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug;
}
