import { ExternalAccount } from "@/features/auth/account";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/account")({ component: ExternalAccount });
