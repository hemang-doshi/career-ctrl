import { BriefcaseBusiness } from "lucide-react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--surface)] px-4">
      <section className="w-full max-w-md rounded-lg border border-[var(--line)] bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-[var(--ink)] text-white">
            <BriefcaseBusiness size={20} />
          </div>
          <div>
            <h1 className="font-semibold">CareerCtrl</h1>
            <p className="text-sm text-[var(--muted)]">Supabase email login</p>
          </div>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
