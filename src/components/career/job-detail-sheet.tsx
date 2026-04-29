"use client";

import { ExternalLink, FileText, Info, ListChecks, NotebookText, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Application, CaptureDraft, Job } from "@/lib/career-data";
import { averageConfidence, getSourceDomain } from "@/lib/ingestion-ui";
import { ConfidenceBadge } from "./confidence-badge";

type DetailTarget =
  | { type: "job"; job: Job; application?: Application }
  | { type: "draft"; draft: CaptureDraft };

function textOrFallback(value: string | undefined | null, fallback = "Not captured yet") {
  return value?.trim() ? value : fallback;
}

function ListSection({ empty, items }: { empty: string; items?: string[] }) {
  if (!items?.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
      {items.map((item) => (
        <li className="rounded-md bg-muted/50 px-3 py-2" key={item}>
          {item}
        </li>
      ))}
    </ul>
  );
}

export function JobDetailSheet({
  onOpenChange,
  open,
  target,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  target: DetailTarget | null;
}) {
  const job = target?.type === "job" ? target.job : undefined;
  const draft = target?.type === "draft" ? target.draft : undefined;
  const metadata = job?.extractionMetadata ?? draft?.extractionMetadata;
  const title = job?.title ?? draft?.title ?? "Unknown role";
  const company = job?.company ?? draft?.company ?? "Unknown company";
  const sourceUrl = job?.sourceUrl ?? draft?.sourceUrl ?? "";
  const sourceType = job?.sourceType ?? draft?.sourceType;
  const sourceExcerpt = job?.sourceExcerpt ?? draft?.sourceExcerpt;
  const confidence = averageConfidence(job?.confidence ?? draft?.confidence);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="gap-3 text-left">
          <div className="flex flex-wrap gap-2">
            <ConfidenceBadge
              confidence={confidence}
              fetchStatus={metadata?.fetchStatus}
              reviewReasons={metadata?.reviewReasons}
              sourceType={sourceType}
              warnings={metadata?.warnings}
            />
            <Badge variant="secondary">{sourceType ?? "source pending"}</Badge>
            {metadata?.fetchStatus && <Badge variant="outline">{metadata.fetchStatus}</Badge>}
          </div>
          <SheetTitle className="text-2xl">{title || "Unknown role"}</SheetTitle>
          <p className="text-sm text-muted-foreground">
            {company || "Unknown company"} · {textOrFallback(job?.location ?? draft?.location, "Location pending")}
          </p>
          {sourceUrl && (
            <a
              className="inline-flex h-8 w-fit items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-primary transition-colors hover:bg-muted"
              href={sourceUrl}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink data-icon="inline-start" />
              Open {getSourceDomain(sourceUrl)}
            </a>
          )}
        </SheetHeader>

        <div className="mt-6 flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="size-4" />
                Overview
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-muted-foreground">Current status</p>
                <p className="font-medium">{target?.type === "job" ? target.application?.status ?? "wishlist" : "Draft review"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Source</p>
                <p className="font-medium">{getSourceDomain(sourceUrl)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Work mode</p>
                <p className="font-medium">{textOrFallback(metadata?.workMode, "Work mode pending")}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Compensation</p>
                <p className="font-medium">{textOrFallback(metadata?.compensation, "Comp pending")}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4" />
                Extracted Signal
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-md bg-muted/60 p-3 text-sm leading-6 text-muted-foreground">
                {textOrFallback(sourceExcerpt, "No source excerpt yet. The job goblin is hungry.")}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ListChecks className="size-4" />
                Responsibilities
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ListSection empty="No responsibilities extracted yet." items={metadata?.responsibilities} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ListChecks className="size-4" />
                Requirements
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ListSection empty="No requirements extracted yet." items={metadata?.requirements} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="size-4" />
                Evidence
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ListSection empty="No evidence snippets captured yet." items={metadata?.evidence} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="size-4" />
                Review Diagnostics
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ListSection empty="No review reasons. Suspiciously peaceful." items={metadata?.reviewReasons} />
              <Separator />
              <ListSection empty="No warnings captured." items={metadata?.warnings} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <NotebookText className="size-4" />
                Application Notes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                {textOrFallback(job ? target?.type === "job" ? target.application?.notes : "" : "", "No notes yet. Review before this sneaks into your tracker.")}
              </p>
            </CardContent>
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  );
}
