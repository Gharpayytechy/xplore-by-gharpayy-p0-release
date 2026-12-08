import { AuthForm } from "@/features/auth/account";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/login")({ component: () => <AuthForm portal="external" /> });
