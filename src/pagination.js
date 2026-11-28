export function paginate(items, page = 1, size = 50) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return {page:current, pages, items:items.slice((current - 1) * size, current * size)};
}
