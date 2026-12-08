import { AuthForm } from "@/features/auth/account";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/register")({
  component: () => <AuthForm portal="external" register />,
});
