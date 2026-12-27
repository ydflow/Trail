export function calendarDay(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s))) return;
  const date = new Date(s);
  return date.toISOString().slice(0, 10) === s ? date.valueOf() / 86_400_000 : undefined;
}
