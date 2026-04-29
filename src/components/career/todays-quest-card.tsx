"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Application, CaptureDraft } from "@/lib/career-data";
import { buildTodaysQuest } from "@/lib/ingestion-ui";

export function TodaysQuestCard({
  applications,
  captureDrafts,
  onNavigate,
}: {
  applications: Application[];
  captureDrafts: CaptureDraft[];
  onNavigate: (view: string) => void;
}) {
  const quest = buildTodaysQuest({ applications, captureDrafts });

  return (
    <Card className="border-primary/15 bg-primary/5 shadow-none">
      <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Sparkles className="size-4" />
            {quest.headline}
          </div>
          <p className="mt-1 text-base font-semibold">{quest.description}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
            {quest.stats.map((stat) => (
              <div key={stat.label} className="rounded-md border bg-background/80 px-3 py-2">
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="text-sm font-semibold">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>
        <Button className="w-full shrink-0 md:w-fit" onClick={() => onNavigate(quest.targetView)}>
          {quest.ctaLabel}
          <ArrowRight data-icon="inline-end" />
        </Button>
      </CardContent>
    </Card>
  );
}
