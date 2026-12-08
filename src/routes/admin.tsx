import { AdminLayout } from "@/features/admin/components/admin-layout";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin")({ component: AdminLayout });
