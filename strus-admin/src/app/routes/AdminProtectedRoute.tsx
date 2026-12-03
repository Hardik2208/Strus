import React from "react";
import { Navigate, Outlet } from "react-router-dom";

import { ErrorState } from "../../components/ui/ErrorState";
import { RouteLoading } from "../../components/ui/RouteLoading";
import { useAdminAuthStore } from "../../features/auth/store/admin-auth.store";
import { resolveAdminRoute } from "./admin-route-decision";

export const AdminProtectedRoute: React.FC = () => {
  const status = useAdminAuthStore((state) => state.status);
  const error = useAdminAuthStore((state) => state.error);
  const retry = useAdminAuthStore((state) => state.retry);
  const decision = resolveAdminRoute(status, "protected");

  if (decision === "loading") {
    return <RouteLoading />;
  }

  if (decision === "login") {
    return (
      <Navigate
        to="/login"
        replace
        state={
          status === "expired"
            ? { reason: "session-expired" }
            : undefined
        }
      />
    );
  }

  if (decision === "access-denied") {
    return <Navigate to="/access-denied" replace />;
  }

  if (decision === "error") {
    return (
      <ErrorState
        message={
          error ??
          "The administrator access check could not be completed."
        }
        onRetry={() => {
          void retry();
        }}
      />
    );
  }

  return <Outlet />;
};
