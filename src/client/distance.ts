export type Point = { lat: number; lon: number };

/** Khoảng cách đường chim bay (công thức haversine). */
export function distanceMeters(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const number = (value: number, digits: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });

export const NEARBY = "Ngay cạnh nhau";

export function distanceText(meters: number): string {
  if (meters < 50) return NEARBY;
  if (meters < 995) return `${Math.round(meters / 10) * 10} m`;
  return `${number(meters / 1000, meters < 10_000 ? 1 : 0)} km`;
}

export function ageText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  return `${Math.floor(minutes / 1440)} ngày trước`;
}
