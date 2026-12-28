// Store opaque hex colors regardless of the notation used in the editor.
export function parseCalendarColor(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (/^#?[0-9a-f]{6}$/.test(text)) return `#${text.replace(/^#/, "")}`;
  if (/^#?[0-9a-f]{3}$/.test(text))
    return `#${text
      .replace(/^#/, "")
      .split("")
      .map((digit) => digit + digit)
      .join("")}`;
  const match = text.match(/^(rgb|hsl)\(([^)]+)\)$/);
  if (!match) return null;
  const parts = match[2].trim().split(/\s*,\s*|\s+/);
  if (
    parts.length !== 3 ||
    !parts.every((part) => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:%|deg)?$/.test(part))
  )
    return null;
  const numbers = parts.map(parseFloat);
  if (numbers.some((number) => !Number.isFinite(number))) return null;
  let channels: number[];
  if (match[1] === "rgb") {
    if (parts.some((part) => part.endsWith("deg"))) return null;
    channels = numbers.map((number, index) =>
      parts[index].endsWith("%") ? (number * 255) / 100 : number,
    );
    if (channels.some((channel) => channel < 0 || channel > 255)) return null;
  } else {
    if (parts[0].endsWith("%") || !parts[1].endsWith("%") || !parts[2].endsWith("%")) return null;
    const h = ((numbers[0] % 360) + 360) % 360;
    const s = numbers[1] / 100,
      l = numbers[2] / 100;
    if (s < 0 || s > 1 || l < 0 || l > 1) return null;
    const a = s * Math.min(l, 1 - l);
    channels = [0, 8, 4].map((offset) => {
      const k = (offset + h / 30) % 12;
      return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    });
  }
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}
