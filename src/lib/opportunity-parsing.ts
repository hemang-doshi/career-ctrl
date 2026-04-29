const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: "...",
};

function decodeEntity(entity: string) {
  if (!entity) return "";

  const named = ENTITY_MAP[entity.toLowerCase()];
  if (named) return named;

  if (entity.startsWith("#x") || entity.startsWith("#X")) {
    const codePoint = Number.parseInt(entity.slice(2), 16);
    return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : `&${entity};`;
  }

  if (entity.startsWith("#")) {
    const codePoint = Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : `&${entity};`;
  }

  return `&${entity};`;
}

export function decodeHtmlEntities(input: string) {
  return input.replace(/&([#a-zA-Z0-9]+);/g, (_match, entity: string) => decodeEntity(entity));
}

export function stripHtmlToPlainText(input: string) {
  const withoutScripts = input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ");

  const withBreaks = withoutScripts
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|section|article|ul|ol|li|h[1-6])\s*>/gi, "\n\n")
    .replace(/<\s*(p|div|section|article|ul|ol|h[1-6])\b[^>]*>/gi, "\n\n")
    .replace(/<\s*li\b[^>]*>/gi, "\n- ");

  return decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, " "));
}

export function sanitizeOpportunityText(input: unknown, options?: { maxLength?: number }) {
  const raw =
    typeof input === "string"
      ? input
      : typeof input === "number" || typeof input === "boolean"
        ? String(input)
        : "";

  const text = stripHtmlToPlainText(raw)
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/[ ]+\n/g, "\n")
    .replace(/\n[ ]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!options?.maxLength || text.length <= options.maxLength) return text;
  return text.slice(0, options.maxLength).trim();
}

function splitTagCandidates(value: string) {
  return value
    .split(/[,|\n]+/)
    .map((item) => sanitizeOpportunityText(item, { maxLength: 80 }))
    .filter(Boolean);
}

export function sanitizeOpportunityTags(input: unknown) {
  const values = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? [input]
      : [];

  const seen = new Set<string>();
  const tags: string[] = [];

  for (const value of values) {
    const chunks = splitTagCandidates(typeof value === "string" ? value : String(value ?? ""));
    for (const chunk of chunks) {
      const key = chunk.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        tags.push(chunk);
      }
    }
  }

  return tags.slice(0, 16);
}

export type OpportunityCoreFieldScore = {
  title: number;
  company: number;
  sourceUrl: number;
  description: number;
  tags: number;
  overall: number;
  weakFields: Array<"title" | "company" | "sourceUrl" | "description" | "tags">;
};

function scoreSourceUrl(sourceUrl: string) {
  try {
    const parsed = new URL(sourceUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? 1 : 0;
  } catch {
    return 0;
  }
}

function scoreDescription(description: string) {
  if (description.length >= 320) return 1;
  if (description.length >= 160) return 0.78;
  if (description.length >= 80) return 0.55;
  if (description.length > 0) return 0.32;
  return 0;
}

function round(input: number) {
  return Math.round(input * 1000) / 1000;
}

export function scoreOpportunityCoreFields(input: {
  title: string;
  company: string;
  sourceUrl: string;
  description: string;
  tags: string[];
}): OpportunityCoreFieldScore {
  const title = input.title.length >= 5 ? 1 : input.title.length > 0 ? 0.45 : 0;
  const company = input.company.length >= 2 ? 1 : input.company.length > 0 ? 0.45 : 0;
  const sourceUrl = scoreSourceUrl(input.sourceUrl);
  const description = scoreDescription(input.description);
  const tags = input.tags.length >= 3 ? 1 : input.tags.length >= 1 ? 0.7 : 0.35;

  const overall = round(title * 0.24 + company * 0.2 + sourceUrl * 0.2 + description * 0.26 + tags * 0.1);

  const weakFields: OpportunityCoreFieldScore["weakFields"] = [];
  if (title < 0.55) weakFields.push("title");
  if (company < 0.55) weakFields.push("company");
  if (sourceUrl < 0.55) weakFields.push("sourceUrl");
  if (description < 0.55) weakFields.push("description");
  if (tags < 0.55) weakFields.push("tags");

  return {
    title: round(title),
    company: round(company),
    sourceUrl: round(sourceUrl),
    description: round(description),
    tags: round(tags),
    overall,
    weakFields,
  };
}

export function shouldAttemptOpportunityRepair(score: OpportunityCoreFieldScore) {
  return score.overall < 0.68 || score.weakFields.some((field) => field !== "tags");
}
