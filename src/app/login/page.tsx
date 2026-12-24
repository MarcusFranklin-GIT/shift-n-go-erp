import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="dark-backdrop flex min-h-dvh flex-1 items-center justify-center p-4">
      <LoginForm notOwner={error === "not_owner"} />
    </div>
  );
}
