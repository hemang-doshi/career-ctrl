import { createHash } from "node:crypto";

type ParseArtifactInput = {
  rawArtifactId: string;
  connectorInstanceId: string;
  provider: string;
  parserVersion: string;
  rawText: string;
  metadata: Record<string, unknown>;
};

type ParsedPayload = {
  title?: string;
  companyName?: string;
  locationText?: string;
  descriptionText?: string;
  sourceUrl?: string;
  canonicalUrl?: string | null;
  employmentType?: string;
  remoteMode?: string;
  postedAt?: string | null;
  providerJobKey?: string | null;
  compensation?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function stripHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeUrl(value: string) {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;

    for (const key of Array.from(url.searchParams.keys())) {
      if (key.startsWith("utm_") || key === "gh_jid" || key === "lever-source" || key === "source") {
        url.searchParams.delete(key);
      }
    }

    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString().replace(/\?$/, "");
  } catch {
    return null;
  }
}

function inferEmploymentType(value: string) {
  const lower = value.toLowerCase();
  if (/\bfull[ -]?time\b/.test(lower)) return "full_time";
  if (/\bpart[ -]?time\b/.test(lower)) return "part_time";
  if (/\b(contract|freelance)\b/.test(lower)) return "contract";
  if (/\bintern(ship)?\b/.test(lower)) return "internship";
  if (/\btemporary\b/.test(lower)) return "temporary";
  return "unknown";
}

function inferRemoteMode(value: string) {
  const lower = value.toLowerCase();
  if (lower.includes("hybrid")) return "hybrid";
  if (lower.includes("remote")) return "remote";
  if (lower.includes("onsite") || lower.includes("on-site")) return "onsite";
  return "unknown";
}

function fingerprintFor(input: { companyName: string; title: string; locationText: string }) {
  const normalized = [input.companyName, input.title, input.locationText]
    .map((value) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())
    .join("|");

  return createHash("sha256").update(normalized).digest("hex");
}

function parseGreenhouse(payload: Record<string, unknown>, metadata: Record<string, unknown>): ParsedPayload {
  const location = asObject(payload.location);
  const metadataEntries = Array.isArray(payload.metadata) ? payload.metadata : [];
  const employmentMeta = metadataEntries
    .map((entry) => asObject(entry))
    .find((entry) => asString(entry.name).toLowerCase() === "employment type");

  return {
    title: asString(payload.title),
    companyName: asString(metadata.companyName),
    locationText: asString(location.name),
    descriptionText: stripHtml(asString(payload.content)),
    sourceUrl: asString(payload.absolute_url),
    canonicalUrl: normalizeUrl(asString(payload.absolute_url)),
    providerJobKey: asString(metadata.sourceIdentifier) || null,
    employmentType: inferEmploymentType(
      `${asString(employmentMeta?.value)} ${stripHtml(asString(payload.content))}`,
    ),
    remoteMode: inferRemoteMode(asString(location.name)),
    metadata: {
      sourceIdentifier: asString(metadata.sourceIdentifier) || null,
    },
  };
}

function parseLever(payload: Record<string, unknown>, metadata: Record<string, unknown>): ParsedPayload {
  const categories = asObject(payload.categories);
  const locationText = asString(categories.location);
  const companyName = asString(payload.company) || asString(metadata.companyName);

  return {
    title: asString(payload.text),
    companyName,
    locationText,
    descriptionText: stripHtml(asString(payload.descriptionPlain) || asString(payload.description)),
    sourceUrl: asString(payload.hostedUrl),
    canonicalUrl: normalizeUrl(asString(payload.hostedUrl)),
    providerJobKey: asString(metadata.sourceIdentifier) || null,
    employmentType: inferEmploymentType(asString(categories.commitment)),
    remoteMode: inferRemoteMode(locationText),
    metadata: {
      sourceIdentifier: asString(metadata.sourceIdentifier) || null,
      team: asString(categories.team) || null,
    },
  };
}

function parseGeneric(provider: string, payload: Record<string, unknown>, metadata: Record<string, unknown>): ParsedPayload {
  const sourceUrl =
    asString(payload.url) ||
    asString(payload.sourceUrl) ||
    asString(metadata.sourceUrl) ||
    asString(metadata.targetUrl);
  const locationText = asString(payload.location) || asString(payload.locationText);
  const employmentText = asString(payload.employmentType) || asString(payload.commitment);

  return {
    title: asString(payload.title) || asString(payload.name),
    companyName: asString(payload.company) || asString(payload.companyName),
    locationText,
    descriptionText: stripHtml(
      asString(payload.descriptionPlain) ||
        asString(payload.description) ||
        asString(payload.content) ||
        asString(payload.rawText),
    ),
    sourceUrl,
    canonicalUrl: normalizeUrl(sourceUrl),
    providerJobKey: asString(metadata.sourceIdentifier) || asString(payload.id) || null,
    employmentType: inferEmploymentType(employmentText),
    remoteMode: inferRemoteMode(locationText),
    metadata: {
      sourceIdentifier: asString(metadata.sourceIdentifier) || null,
      provider,
    },
  };
}

function parsePayload(provider: string, rawText: string, metadata: Record<string, unknown>) {
  if (!rawText.trim()) {
    return {
      parseStatus: "failed" as const,
      parsed: null,
      warnings: ["Artifact content was empty."],
    };
  }

  let payload: Record<string, unknown>;
  try {
    payload = asObject(JSON.parse(rawText));
  } catch {
    payload = {
      rawText,
      title: asString(metadata.title),
      company: asString(metadata.companyName),
      url: asString(metadata.sourceUrl),
    };
  }

  const parsed =
    provider === "greenhouse"
      ? parseGreenhouse(payload, metadata)
      : provider === "lever"
        ? parseLever(payload, metadata)
        : parseGeneric(provider, payload, metadata);

  const warnings: string[] = [];
  if (!parsed.title) warnings.push("Parser could not infer a job title.");
  if (!parsed.companyName) warnings.push("Parser could not infer a company name.");
  if (!parsed.descriptionText) warnings.push("Parser could not infer a useful job description.");
  if (!parsed.sourceUrl) warnings.push("Parser could not infer a source URL.");

  if (warnings.length >= 3) {
    return {
      parseStatus: "failed" as const,
      parsed,
      warnings,
    };
  }

  return {
    parseStatus: warnings.length > 0 ? ("partial" as const) : ("parsed" as const),
    parsed,
    warnings,
  };
}

export function parseArtifactToCandidate(input: ParseArtifactInput) {
  const metadata = asObject(input.metadata);
  const result = parsePayload(input.provider, input.rawText, metadata);
  const parsed = result.parsed;

  const title = parsed?.title || "Unknown role";
  const companyName = parsed?.companyName || "Unknown company";
  const locationText = parsed?.locationText || "";
  const descriptionText = parsed?.descriptionText || "";
  const sourceUrl = parsed?.sourceUrl || asString(metadata.sourceUrl) || "https://example.invalid/jobs/unknown";
  const canonicalUrl = parsed?.canonicalUrl ?? normalizeUrl(sourceUrl);

  return {
    rawArtifactId: input.rawArtifactId,
    connectorInstanceId: input.connectorInstanceId,
    crawlTaskId: null,
    provider: input.provider,
    providerJobKey: parsed?.providerJobKey ?? null,
    sourceUrl,
    canonicalUrl,
    title,
    companyName,
    locationText,
    descriptionText,
    remoteMode: parsed?.remoteMode ?? inferRemoteMode(locationText),
    employmentType: parsed?.employmentType ?? inferEmploymentType(descriptionText),
    compensation: parsed?.compensation ?? {},
    fingerprint: fingerprintFor({ companyName, title, locationText }),
    parseStatus: result.parseStatus,
    parserVersion: input.parserVersion,
    postedAt: parsed?.postedAt ?? null,
    metadata: {
      ...(parsed?.metadata ?? {}),
      parseWarnings: result.warnings,
    },
  };
}
