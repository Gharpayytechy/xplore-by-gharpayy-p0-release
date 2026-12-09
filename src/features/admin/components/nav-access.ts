import { adminLinks } from "./admin-layout";

/**
 * Whether a console page is open to the signed-in role. Display only: every API call is
 * authorized again on the server from the stored role.
 */
export const canOpen = (path: string, permissions: readonly string[]) => {
  const link = adminLinks.find((item) => item.path === path);
  return !link || link.needs === null || permissions.includes(link.needs);
};
