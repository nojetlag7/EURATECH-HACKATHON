/** Models of generation 3 and later accept a thinking level; older ones reject it. Pure, for tests. */
export function thinks(model: string): boolean {
  const m = model.match(/^gemini-(\d+)/);
  return !!m && Number(m[1]) >= 3;
}
