import React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  LogIn,
  ShieldAlert,
} from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { env } from "../../../lib/config/env";
import { useAdminAuthStore } from "../store/admin-auth.store";
import styles from "./AccessDeniedPage.module.css";

export const AccessDeniedPage: React.FC = () => {
  const navigate = useNavigate();
  const status = useAdminAuthStore((state) => state.status);
  const logout = useAdminAuthStore((state) => state.logout);

  const handleDifferentAccount = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <main className={styles.page}>
      <Card className={styles.card}>
        <div className={styles.icon} aria-hidden="true">
          <ShieldAlert size={26} />
        </div>

        <p className={styles.eyebrow}>Platform administration</p>
        <h1>Access denied</h1>

        <p className={styles.message}>
          This account cannot access the Strus admin console.
          Administrator access requires an active platform
          administrator record. Workspace roles and ordinary Strus
          accounts do not grant platform access.
        </p>

        <div className={styles.actions}>
          {status === "authenticated" ? (
            <Button onClick={() => navigate("/", { replace: true })}>
              <ArrowLeft size={16} />
              Return to dashboard
            </Button>
          ) : (
            <Button onClick={() => void handleDifferentAccount()}>
              <LogIn size={16} />
              Sign in with a different account
            </Button>
          )}

          <a className={styles.secondaryLink} href={env.userAppUrl}>
            Return to Strus
          </a>
        </div>

        <p className={styles.help}>
          If you believe this is a mistake, contact a Strus platform
          super administrator. Access is never granted from the
          browser.
        </p>

        <Link className={styles.loginLink} to="/login">
          Back to administrator sign in
        </Link>
      </Card>
    </main>
  );
};
