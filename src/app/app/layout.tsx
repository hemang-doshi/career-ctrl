import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  return children;
}
