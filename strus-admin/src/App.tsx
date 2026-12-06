import { useEffect } from "react";
import {
  HashRouter,
  Route,
  Routes,
} from "react-router-dom";

import { AdminProtectedRoute } from "./app/routes/AdminProtectedRoute";
import { AdminPublicRoute } from "./app/routes/AdminPublicRoute";
import { AdminLayout } from "./app/layouts/AdminLayout";
import { AdminDashboardPage } from "./features/admin/pages/AdminDashboardPage";
import { AdminStatisticsPage } from "./features/admin/statistics/pages/AdminStatisticsPage";
import { AdminAdministratorsPage } from "./features/admin/pages/AdminAdministratorsPage";
import { AdminAdministratorCreatePage } from "./features/admin/pages/AdminAdministratorCreatePage";
import { AdminAdministratorDetailPage } from "./features/admin/pages/AdminAdministratorDetailPage";
import { AdminNotFoundPage } from "./features/admin/pages/AdminNotFoundPage";
import { AdminDisputesPage } from "./features/admin/disputes/pages/AdminDisputesPage";
import { AdminDisputeDetailPage } from "./features/admin/disputes/pages/AdminDisputeDetailPage";
import { AdminAuditLogsPage } from "./features/admin/audit-logs/pages/AdminAuditLogsPage";
import { AdminUserDetailPage } from "./features/admin/users/pages/AdminUserDetailPage";
import { AdminUsersPage } from "./features/admin/users/pages/AdminUsersPage";
import { AccessDeniedPage } from "./features/auth/pages/AccessDeniedPage";
import { AdminLoginPage } from "./features/auth/pages/AdminLoginPage";
import { adminAuthStore } from "./features/auth/store/admin-auth.store";

export default function App() {
  useEffect(() => {
    void adminAuthStore.getState().initialize();
  }, []);

  return (
    <HashRouter>
      <Routes>
        <Route element={<AdminPublicRoute />}>
          <Route path="/login" element={<AdminLoginPage />} />
        </Route>

        <Route
          path="/access-denied"
          element={<AccessDeniedPage />}
        />

        <Route element={<AdminProtectedRoute />}>
          <Route element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="statistics"
              element={<AdminStatisticsPage />}
            />
            <Route path="users" element={<AdminUsersPage />} />
            <Route
              path="users/:userId"
              element={<AdminUserDetailPage />}
            />
            <Route
              path="disputes"
              element={<AdminDisputesPage />}
            />
            <Route
              path="disputes/:disputeId"
              element={<AdminDisputeDetailPage />}
            />
            <Route path="administrators" element={<AdminAdministratorsPage />} />
            <Route
              path="administrators/create"
              element={<AdminAdministratorCreatePage />}
            />
            <Route
              path="administrators/:adminId"
              element={<AdminAdministratorDetailPage />}
            />
            <Route
              path="audit-logs"
              element={<AdminAuditLogsPage />}
            />
          </Route>
        </Route>

        <Route path="*" element={<AdminNotFoundPage />} />
      </Routes>
    </HashRouter>
  );
}
