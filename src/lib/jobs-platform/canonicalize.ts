import type { JobCandidate } from "./types.ts";

function normalizeUrl(value?: string | null) {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString().replace(/\?$/, "");
  } catch {
    return null;
  }
}

function scoreSourceQuality(candidate: JobCandidate) {
  let score = 0.35;
  if (candidate.parseStatus === "parsed") score += 0.25;
  if (candidate.canonicalUrl) score += 0.15;
  if (candidate.descriptionText.length >= 160) score += 0.1;
  if (candidate.locationText) score += 0.05;
  if (candidate.postedAt) score += 0.05;
  return Math.min(0.99, Number(score.toFixed(4)));
}

export function deriveCanonicalDedupeKey(candidate: JobCandidate) {
  const normalizedCanonicalUrl = normalizeUrl(candidate.canonicalUrl);
  const normalizedSourceUrl = normalizeUrl(candidate.sourceUrl);
  const providerKey = candidate.providerJobKey?.trim();

  if (normalizedCanonicalUrl && normalizedCanonicalUrl !== normalizedSourceUrl) {
    return `url:${normalizedCanonicalUrl}`;
  }
  if (normalizedSourceUrl) {
    return `source:${normalizedSourceUrl}`;
  }
  if (providerKey) {
    return `provider:${candidate.provider}:${providerKey}`;
  }

  const normalizedTitle = candidate.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const normalizedCompany = candidate.companyName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const normalizedLocation = (candidate.locationText ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `fingerprint:${normalizedCompany}|${normalizedTitle}|${normalizedLocation}|${candidate.fingerprint}`;
}

export function buildCanonicalJobUpsert(candidate: JobCandidate, options?: { now?: string }) {
  const now = options?.now ?? new Date().toISOString();
  const canonicalUrl = normalizeUrl(candidate.canonicalUrl) ?? normalizeUrl(candidate.sourceUrl);

  return {
    dedupe_key: canonicalUrl ? `url:${canonicalUrl}` : deriveCanonicalDedupeKey(candidate),
    canonical_url: canonicalUrl,
    title: candidate.title,
    company_name: candidate.companyName,
    location_text: candidate.locationText ?? null,
    description_text: candidate.descriptionText,
    summary_text: candidate.descriptionText.slice(0, 280) || null,
    remote_mode: candidate.remoteMode,
    employment_type: candidate.employmentType,
    compensation_json: candidate.compensation ?? {},
    tags: Array.isArray(candidate.metadata.tags) ? candidate.metadata.tags : [],
    source_quality_score: scoreSourceQuality(candidate),
    active: true,
    published_at: candidate.postedAt ?? null,
    first_seen_at: now,
    last_seen_at: now,
    metadata_json: {
      fingerprint: candidate.fingerprint,
      parseStatus: candidate.parseStatus,
      parserVersion: candidate.parserVersion,
      ...candidate.metadata,
    },
    updated_at: now,
  };
}

export function buildJobProvenanceRecord(
  candidate: JobCandidate,
  canonicalJobId: string,
  options?: { now?: string },
) {
  const now = options?.now ?? new Date().toISOString();

  return {
    canonical_job_id: canonicalJobId,
    job_candidate_id: candidate.id,
    raw_artifact_id: candidate.rawArtifactId,
    connector_instance_id: candidate.connectorInstanceId,
    provider: candidate.provider,
    provider_job_key: candidate.providerJobKey ?? null,
    source_url: candidate.sourceUrl,
    canonical_url: normalizeUrl(candidate.canonicalUrl) ?? normalizeUrl(candidate.sourceUrl),
    observed_at: now,
    is_primary: true,
    metadata_json: {
      fingerprint: candidate.fingerprint,
      parseStatus: candidate.parseStatus,
    },
  };
}
