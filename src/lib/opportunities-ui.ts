import type { Opportunity } from "./opportunity-types";

export function mergeOpportunityPage(
  current: Opportunity[],
  nextPage: Opportunity[],
  page: number,
) {
  if (page <= 1) return [...nextPage];

  const seen = new Set(current.map((item) => item.id));
  const appended = nextPage.filter((item) => !seen.has(item.id));
  return [...current, ...appended];
}

export function prependUnseenOpportunities(
  current: Opportunity[],
  refreshedFirstPage: Opportunity[],
) {
  const seen = new Set(current.map((item) => item.id));
  const unseen = refreshedFirstPage.filter((item) => !seen.has(item.id));
  return unseen.length > 0 ? [...unseen, ...current] : current;
}

export function resolveSelectedOpportunityId(
  opportunities: Opportunity[],
  currentSelectedId?: string,
) {
  if (currentSelectedId && opportunities.some((item) => item.id === currentSelectedId)) {
    return currentSelectedId;
  }

  return opportunities[0]?.id ?? "";
}

export function shouldRunQuietRefresh(
  lastRefreshAt: string | undefined,
  now: number,
  minIntervalMs: number,
) {
  if (!lastRefreshAt) return true;

  const last = Date.parse(lastRefreshAt);
  if (!Number.isFinite(last)) return true;
  return now - last >= minIntervalMs;
}
