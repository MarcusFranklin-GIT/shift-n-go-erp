import { redirect } from "next/navigation";
import { ownerState } from "@/server/auth/owner";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  // The real "already signed in" check; the proxy only sees that a cookie exists.
  const { status } = await ownerState();
  if (status === "owner") redirect("/");

  return (
    <div className="dark-backdrop flex min-h-dvh flex-1 items-center justify-center p-4">
      <LoginForm notOwner={status === "not_owner"} />
    </div>
  );
}
