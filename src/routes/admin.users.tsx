import { StaffUsers } from "@/features/auth/staff-users";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/users")({ component: StaffUsers });
