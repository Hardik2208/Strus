import type { AdminAuthStatus } from "../../features/auth/store/admin-auth.store";

export type AdminRouteArea =
  | "protected"
  | "public"
  | "access-denied";

export type AdminRouteDecision =
  | "loading"
  | "allow"
  | "login"
  | "dashboard"
  | "access-denied"
  | "error";

/**
 * Pure routing decision used by the route guards. Keeping this free of React
 * and router state makes every access branch directly testable.
 */
export function resolveAdminRoute(
  status: AdminAuthStatus,
  area: AdminRouteArea
): AdminRouteDecision {
  if (area === "access-denied") {
    return "allow";
  }

  if (status === "loading") {
    return "loading";
  }

  if (area === "public") {
    if (status === "authenticated") {
      return "dashboard";
    }

    if (status === "forbidden") {
      return "access-denied";
    }

    return "allow";
  }

  switch (status) {
    case "authenticated":
      return "allow";
    case "anonymous":
    case "expired":
      return "login";
    case "forbidden":
      return "access-denied";
    case "error":
      return "error";
    default:
      return "login";
  }
}
