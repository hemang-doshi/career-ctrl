const CONTROL_OR_WHITESPACE = /[\u0000-\u0020\u007f]/;

export type ExternalUrlOptions = {
  allowHttpLocalhost?: boolean;
};

export function normalizeExternalJobUrl(
  value: unknown,
  options: ExternalUrlOptions = {},
): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  if (value !== value.trim()) return null;
  if (CONTROL_OR_WHITESPACE.test(value) || value.includes("\\")) return null;
  if (value.startsWith("//")) return null;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol === "https:") return parsed.href;
  if (options.allowHttpLocalhost && parsed.protocol === "http:" && isLocalhost(parsed.hostname)) {
    return parsed.href;
  }
  return null;
}

function isLocalhost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}
