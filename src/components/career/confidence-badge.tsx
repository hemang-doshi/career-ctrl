"use client";

import { AlertTriangle, Ban, CheckCircle2, Copy, Eye, FileQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  averageConfidence,
  getCaptureConfidenceLabel,
  type ConfidenceTone,
} from "@/lib/ingestion-ui";
import { cn } from "@/lib/utils";

const toneClasses: Record<ConfidenceTone, string> = {
  success: "border-green-200 bg-green-50 text-green-700",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  destructive: "border-destructive/20 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted text-muted-foreground",
  info: "border-sky-200 bg-sky-50 text-sky-700",
};

const toneIcons: Record<ConfidenceTone, typeof CheckCircle2> = {
  success: CheckCircle2,
  warning: Eye,
  destructive: Ban,
  muted: FileQuestion,
  info: AlertTriangle,
};

export function ConfidenceBadge({
  className,
  confidence,
  fetchStatus,
  reviewReasons,
  sourceType,
  warnings,
}: {
  className?: string;
  confidence?: number | Record<string, number> | null;
  reviewReasons?: string[];
  warnings?: string[];
  fetchStatus?: string | null;
  sourceType?: string | null;
}) {
  const score = typeof confidence === "number" ? confidence : averageConfidence(confidence);
  const label = getCaptureConfidenceLabel({
    confidence: score,
    reviewReasons,
    warnings,
    fetchStatus,
    sourceType,
  });
  const Icon = label.label === "Possible duplicate" ? Copy : toneIcons[label.tone];

  return (
    <Badge
      className={cn("gap-1.5 border font-medium", toneClasses[label.tone], className)}
      title={label.description}
      variant="outline"
    >
      <Icon className="size-3.5" />
      {label.label}
    </Badge>
  );
}
