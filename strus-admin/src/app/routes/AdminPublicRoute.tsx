import React from "react";
import { Navigate, Outlet } from "react-router-dom";

import { RouteLoading } from "../../components/ui/RouteLoading";
import { useAdminAuthStore } from "../../features/auth/store/admin-auth.store";
import { resolveAdminRoute } from "./admin-route-decision";

export const AdminPublicRoute: React.FC = () => {
  const status = useAdminAuthStore((state) => state.status);
  const decision = resolveAdminRoute(status, "public");

  if (decision === "loading") {
    return <RouteLoading />;
  }

  if (decision === "dashboard") {
    return <Navigate to="/" replace />;
  }

  if (decision === "access-denied") {
    return <Navigate to="/access-denied" replace />;
  }

  return <Outlet />;
};
