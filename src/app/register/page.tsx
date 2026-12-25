import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getSession } from "@/lib/session";

export default async function Page() {
  if (await getSession()) redirect("/");
  return <AuthForm mode="register" />;
}
