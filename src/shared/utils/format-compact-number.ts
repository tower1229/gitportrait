export function formatCompactNumber(num: number): string {
  if (num >= 100_000_000) return `${Number((num / 100_000_000).toFixed(1))}亿`;
  if (num >= 10_000) return `${Number((num / 10_000).toFixed(1))}万`;
  return num.toLocaleString("zh-CN");
}
