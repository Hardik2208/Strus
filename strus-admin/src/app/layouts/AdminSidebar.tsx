import React from "react";
import { NavLink } from "react-router-dom";
import { ShieldCheck, X } from "lucide-react";

import { useAdminAuthStore } from "../../features/auth/store/admin-auth.store";
import { getVisibleNavigationItems } from "../../features/navigation/admin-navigation";
import styles from "./AdminSidebar.module.css";

export interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  isOpen,
  onClose,
}) => {
  const admin = useAdminAuthStore((state) => state.admin);
  const items = admin
    ? getVisibleNavigationItems(admin.role, Boolean(admin.isPrimaryOwner))
    : [];

  return (
    <aside
      className={`${styles.sidebar} ${
        isOpen ? styles.open : ""
      }`}
      aria-label="Administration navigation"
    >
      <div className={styles.brand}>
        <div className={styles.brandMark} aria-hidden="true">
          <ShieldCheck size={22} />
        </div>

        <div className={styles.brandText}>
          <strong>STRUS</strong>
          <span>Admin console</span>
        </div>

        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      <nav className={styles.navigation}>
        <p className={styles.sectionLabel}>Platform</p>

        {items.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === "/"}
              onClick={onClose}
              className={({ isActive }) =>
                `${styles.navItem} ${
                  isActive ? styles.active : ""
                }`
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span className={styles.navLabel}>
                {item.label}
              </span>

              {!item.available && (
                <span className={styles.soonBadge}>Soon</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className={styles.footer}>
        <span className={styles.footerIcon} aria-hidden="true">
          <ShieldCheck size={16} />
        </span>

        <div>
          <p className={styles.footerTitle}>Restricted access</p>
          <p className={styles.footerText}>
            Platform administrators only
          </p>
        </div>
      </div>
    </aside>
  );
};
