import { redirect } from "next/navigation";
import { ownerState } from "@/server/auth/owner";
import { SignOutButton } from "./sign-out-button";
import { AppShell } from "@/components/app/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // /login says why: signed out, or signed in but not the owner.
  if ((await ownerState()).status !== "owner") redirect("/login");

  return <AppShell userActions={<SignOutButton />}>{children}</AppShell>;
}
