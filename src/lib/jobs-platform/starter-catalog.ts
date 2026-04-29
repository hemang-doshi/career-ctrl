import type { CuratedSourceDefinition } from "./provisioning.ts";

const DEFAULT_REFRESH_MINUTES = 90;

function atsGreenhouse(key: string, label: string, boardToken: string): CuratedSourceDefinition {
  return {
    key,
    label,
    connectorType: "ats_company",
    config: { ats: "greenhouse", boardToken },
    refreshIntervalMinutes: DEFAULT_REFRESH_MINUTES,
    metadata: { domain: "tech", roleFamily: "software" },
  };
}

function atsLever(key: string, label: string, companySlug: string): CuratedSourceDefinition {
  return {
    key,
    label,
    connectorType: "ats_company",
    config: { ats: "lever", companySlug },
    refreshIntervalMinutes: DEFAULT_REFRESH_MINUTES,
    metadata: { domain: "tech", roleFamily: "software" },
  };
}

function publicSearch(key: string, label: string, feedUrl: string): CuratedSourceDefinition {
  return {
    key,
    label,
    connectorType: "public_feed",
    config: {
      feedUrl,
      sourceClass: "public_api_search",
      itemPath: "jobs",
      sourceUrlField: "url",
      externalIdField: "id",
    },
    refreshIntervalMinutes: 45,
    metadata: { domain: "tech", roleFamily: "software", sourceClass: "public_api_search" },
  };
}

export const TECH_STARTER_SOURCES: CuratedSourceDefinition[] = [
  atsGreenhouse("gh-stripe", "Stripe (Greenhouse)", "stripe"),
  atsGreenhouse("gh-figma", "Figma (Greenhouse)", "figma"),
  atsGreenhouse("gh-notion", "Notion (Greenhouse)", "notion"),
  atsGreenhouse("gh-openai", "OpenAI (Greenhouse)", "openai"),
  atsGreenhouse("gh-retool", "Retool (Greenhouse)", "retool"),
  atsGreenhouse("gh-ramp", "Ramp (Greenhouse)", "ramp"),
  atsGreenhouse("gh-brex", "Brex (Greenhouse)", "brex"),
  atsGreenhouse("gh-plaid", "Plaid (Greenhouse)", "plaid"),
  atsGreenhouse("gh-anthropic", "Anthropic (Greenhouse)", "anthropic"),
  atsGreenhouse("gh-vercel", "Vercel (Greenhouse)", "vercel"),
  atsLever("lever-netflix", "Netflix (Lever)", "netflix"),
  atsLever("lever-robinhood", "Robinhood (Lever)", "robinhood"),
  atsLever("lever-coinbase", "Coinbase (Lever)", "coinbase"),
  atsLever("lever-scaleai", "Scale AI (Lever)", "scaleai"),
  atsLever("lever-canva", "Canva (Lever)", "canva"),
  atsLever("lever-mongodb", "MongoDB (Lever)", "mongodb"),
  publicSearch(
    "public-remotive-software",
    "Remotive Software Jobs",
    "https://remotive.com/api/remote-jobs?category=software-dev",
  ),
];

export function listTechStarterSourceKeys() {
  return TECH_STARTER_SOURCES.map((source) => source.key);
}
