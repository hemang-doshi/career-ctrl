import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CommandCenter } from "@/features/career/command-center/command-center";
import { WorkspaceSetupState } from "@/features/career/command-center/setup-state";
import { getSupabasePublicEnvStatus } from "@/lib/supabase";
import {
  createSupabaseServerClient,
  getSupabaseServerEnvStatus,
  SupabaseConfigurationError,
} from "@/server/supabase/clients";

export default async function AppPage() {
  await connection();

  const supabaseEnv = getSupabasePublicEnvStatus();
  const serverEnv = getSupabaseServerEnvStatus();
  const missing = Array.from(new Set([...supabaseEnv.missing, ...serverEnv.missing]));

  if (missing.length > 0) {
    return <WorkspaceSetupState missing={missing} />;
  }

  let authenticated = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    authenticated = Boolean(!error && data.user);
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return <WorkspaceSetupState missing={error.missing} />;
    }
    throw error;
  }

  if (!authenticated) redirect("/login");

  return <CommandCenter />;
}
