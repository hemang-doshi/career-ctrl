import { BriefcaseBusiness, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <section className="mx-auto grid min-h-[calc(100vh-4rem)] w-full max-w-5xl items-center gap-8 lg:grid-cols-[1fr_420px]">
        <div className="hidden max-w-2xl lg:block">
          <Badge className="mb-4" variant="secondary">
            Personal job-search OS
          </Badge>
          <h1 className="text-5xl font-semibold tracking-normal">
            Catch jobs, keep signal, and stop letting tabs run your life.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground">
            Sign in to your CareerCtrl workspace for tracker state, capture drafts, resume analysis,
            and queue-backed ingestion diagnostics.
          </p>
          <div className="mt-6 grid max-w-xl gap-3 sm:grid-cols-3">
            {["OTP email auth", "RLS-backed data", "Hard auth wall"].map((item) => (
              <div className="rounded-lg border bg-card p-3 text-sm font-medium" key={item}>
                <ShieldCheck className="mb-2 size-4 text-primary" />
                {item}
              </div>
            ))}
          </div>
        </div>

        <Card className="w-full border-border/80 shadow-sm">
          <CardHeader>
            <div className="mb-3 flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
                <BriefcaseBusiness size={20} />
              </div>
              <div>
                <p className="font-semibold">CareerCtrl</p>
                <p className="text-xs text-muted-foreground">Secure workspace access</p>
              </div>
            </div>
            <CardTitle className="text-2xl">Sign in to your command center</CardTitle>
            <CardDescription>
              Use the same email you used for Supabase auth and enter the one-time code.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
