import { AuthForm } from "@/features/auth/account";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/login")({
  component: () => <AuthForm portal="company" />,
});
