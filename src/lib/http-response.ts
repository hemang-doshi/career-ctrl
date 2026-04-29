type ErrorBody = {
  error?: unknown;
};

export async function readJsonResponseSafe<T>(response: Response): Promise<{
  json: T | null;
  rawText: string;
}> {
  const rawText = await response.text();
  if (!rawText.trim()) {
    return { json: null, rawText };
  }

  try {
    return { json: JSON.parse(rawText) as T, rawText };
  } catch {
    return { json: null, rawText };
  }
}

export function resolveApiErrorMessage(
  response: Response,
  fallback: string,
  body?: ErrorBody | null,
  rawText?: string,
) {
  const structuredError =
    body && typeof body.error === "string" ? body.error.trim() : "";
  if (structuredError) return structuredError;

  const text = rawText?.trim() ?? "";
  if (text && !text.startsWith("<")) {
    return text.length > 280 ? `${text.slice(0, 280)}...` : text;
  }

  return `${fallback} (HTTP ${response.status})`;
}
