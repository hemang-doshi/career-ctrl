#!/usr/bin/env node

const baseUrl = process.env.CAREERCTRL_BASE_URL || "http://127.0.0.1:3000";
const cronSecret = process.env.CRON_SECRET;
const mode = process.argv[2] || "worker";

if (!cronSecret) {
  console.error("CRON_SECRET is required.");
  process.exit(1);
}

const endpoint =
  mode === "provision"
    ? "/api/ingestion/provision"
    : mode === "schedule"
      ? "/api/ingestion/cron"
      : "/api/ingestion/worker";

const response = await fetch(new URL(endpoint, baseUrl), {
  method: "POST",
  headers: {
    "x-cron-secret": cronSecret,
    accept: "application/json",
  },
});

const text = await response.text();
if (!response.ok) {
  console.error(text);
  process.exit(1);
}

console.log(text);
