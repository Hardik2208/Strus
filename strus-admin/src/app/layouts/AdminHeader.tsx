import React, { useState } from "react";
import {
  ChevronDown,
  LogOut,
  Menu,
  ShieldCheck,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

import { StatusBadge } from "../../components/ui/StatusBadge";
import {
  formatAdminRole,
  formatAdminStatus,
  getAdminStatusTone,
} from "../../features/admin/admin-dashboard-view";
import { useAdminAuthStore } from "../../features/auth/store/admin-auth.store";
import { ADMIN_NAVIGATION } from "../../features/navigation/admin-navigation";
import styles from "./AdminHeader.module.css";

function getPageTitle(pathname: string): string {
  const item = ADMIN_NAVIGATION.find(
    (candidate) => candidate.path === pathname
  );

  return item?.label ?? "Admin console";
}

export interface AdminHeaderProps {
  onMenuClick: () => void;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  onMenuClick,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const admin = useAdminAuthStore((state) => state.admin);
  const user = useAdminAuthStore((state) => state.user);
  const logout = useAdminAuthStore((state) => state.logout);
  const [signingOut, setSigningOut] = useState(false);

  const email = admin?.user.email ?? user?.email ?? "";
  const initial = email.charAt(0).toUpperCase() || "A";

  const handleLogout = async () => {
    setSigningOut(true);

    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <button
          type="button"
          className={styles.menuButton}
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu size={20} />
        </button>

        <div>
          <p className={styles.context}>Platform administration</p>
          <h2 className={styles.pageTitle}>
            {getPageTitle(location.pathname)}
          </h2>
        </div>
      </div>

      <div className={styles.right}>
        <span className={styles.verified}>
          <ShieldCheck size={14} />
          Access verified
        </span>

        {admin && (
          <StatusBadge tone={getAdminStatusTone(admin.status)}>
            {formatAdminStatus(admin.status)}
          </StatusBadge>
        )}

        <details className={styles.profile}>
          <summary className={styles.profileTrigger}>
            <span className={styles.avatar} aria-hidden="true">
              {initial}
            </span>

            <span className={styles.profileText}>
              <span className={styles.profileEmail}>{email}</span>
              <span className={styles.profileRole}>
                {admin ? formatAdminRole(admin.role) : "Administrator"}
              </span>
            </span>

            <ChevronDown
              size={15}
              className={styles.chevron}
              aria-hidden="true"
            />
          </summary>

          <div className={styles.menu}>
            <div className={styles.menuHeader}>
              <strong>{email}</strong>
              <span>
                {admin
                  ? formatAdminRole(admin.role)
                  : "Administrator"}
              </span>
            </div>

            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                void handleLogout();
              }}
              disabled={signingOut}
            >
              <LogOut size={16} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </details>
      </div>
    </header>
  );
};
