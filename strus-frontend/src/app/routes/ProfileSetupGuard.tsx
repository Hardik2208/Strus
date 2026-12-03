
import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';

import { useAuthStore } from '../../features/auth/store/auth.store';
import { RouteLoading } from '../../components/ui/RouteLoading';

export const ProfileSetupGuard: React.FC = () => {
  const profileCompleted = useAuthStore(
    (state) => state.profileCompleted,
  );

  if (profileCompleted === null) {
    return <RouteLoading />;
  }

  if (profileCompleted) {
    return <Navigate to="/dashboard/client" replace />;
  }

  return <Outlet />;
};
