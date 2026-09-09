const thb = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  maximumFractionDigits: 0,
});

export function formatBaht(value: number | null | undefined): string {
  if (value == null) return "-";
  return thb.format(value);
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export function label<T extends Record<string, string>>(map: T, key: string | null | undefined): string {
  if (!key) return "-";
  return map[key as keyof T] ?? key;
}
