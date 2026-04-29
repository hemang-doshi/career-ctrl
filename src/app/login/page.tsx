import { BriefcaseBusiness } from "lucide-react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[color:var(--cc-bg)] px-4 text-[color:var(--cc-text)]">
      <section className="w-full max-w-md rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-panel)] p-6 shadow-2xl shadow-black/30">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg border border-[color:var(--cc-line)] bg-[color:var(--cc-elevated)] text-[color:var(--cc-action)]">
            <BriefcaseBusiness size={20} />
          </div>
          <div>
            <h1 className="font-semibold">CareerCtrl</h1>
            <p className="text-sm text-[color:var(--cc-muted)]">
              Sign in to your CareerCtrl workspace.
            </p>
          </div>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
