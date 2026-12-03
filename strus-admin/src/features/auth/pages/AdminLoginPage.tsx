import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  UserCheck,
  LockKeyhole,
  ArrowRight,
} from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import {
  getAdminErrorMessage,
  isForbiddenError,
} from "../../../lib/api/api-error";
import { env } from "../../../lib/config/env";
import {
  adminLoginSchema,
  type AdminLoginFormValues,
} from "../schemas/admin-login.schema";
import { useAdminAuthStore } from "../store/admin-auth.store";
import styles from "./AdminLoginPage.module.css";

interface LoginLocationState {
  reason?: "session-expired";
}

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAdminAuthStore((state) => state.login);
  const [formError, setFormError] = useState<string | null>(null);

  const sessionExpired =
    (location.state as LoginLocationState | null)?.reason ===
    "session-expired";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginFormValues>({
    resolver: zodResolver(adminLoginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: AdminLoginFormValues) => {
    setFormError(null);

    try {
      await login(values);
      navigate("/", { replace: true });
    } catch (error) {
      if (isForbiddenError(error)) {
        navigate("/access-denied", { replace: true });
        return;
      }

      setFormError(getAdminErrorMessage(error));
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.brandPanel}>
        <div className={styles.brandTop}>
          <div className={styles.brandMark} aria-hidden="true">
            <ShieldCheck size={24} />
          </div>
          <div>
            <p className={styles.brandName}>STRUS</p>
            <p className={styles.brandSubtitle}>
              Platform administration
            </p>
          </div>
        </div>

        <div className={styles.brandCopy}>
          <p className={styles.brandEyebrow}>Admin console</p>
          <h1>
            Operate the platform from a dedicated, verified console.
          </h1>
          <p>
            The admin application is separated from the user
            application and resolves platform privilege from the
            Strus backend on every request.
          </p>

          <ul className={styles.brandList}>
            <li>
              <UserCheck size={17} />
              Shared Strus identity. No second credential.
            </li>
            <li>
              <ShieldCheck size={17} />
              Server-verified active platform administrator access.
            </li>
            <li>
              <LockKeyhole size={17} />
              No administrator role is trusted from browser storage.
            </li>
          </ul>
        </div>

        <p className={styles.brandFooter}>
          Restricted to authorised Strus platform administrators.
        </p>
      </section>

      <main className={styles.formPanel}>
        <div className={styles.formCard}>
          <div className={styles.mobileBrand}>
            <div className={styles.brandMark} aria-hidden="true">
              <ShieldCheck size={20} />
            </div>
            <strong>STRUS Admin</strong>
          </div>

          <div className={styles.heading}>
            <p className={styles.eyebrow}>Restricted access</p>
            <h2>Administrator sign in</h2>
            <p>
              Use your existing Strus account. Administrator access
              is confirmed by the backend after sign-in.
            </p>
          </div>

          {sessionExpired && (
            <div className={styles.notice} role="status">
              Your session expired. Sign in again to continue.
            </div>
          )}

          {formError && (
            <div className={styles.errorNotice} role="alert">
              {formError}
            </div>
          )}

          <form
            className={styles.form}
            onSubmit={handleSubmit(onSubmit)}
            noValidate
          >
            <Input
              label="Email"
              type="email"
              autoComplete="username"
              placeholder="you@strus.com"
              error={errors.email?.message}
              disabled={isSubmitting}
              {...register("email")}
            />

            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              error={errors.password?.message}
              disabled={isSubmitting}
              {...register("password")}
            />

            <Button
              type="submit"
              fullWidth
              size="lg"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                "Verifying access…"
              ) : (
                <>
                  Sign in
                  <ArrowRight size={17} />
                </>
              )}
            </Button>
          </form>

          <p className={styles.help}>
            Access is limited to active platform administrators. If
            you need access, contact a Strus platform super
            administrator.
          </p>

          <div className={styles.footer}>
            <a href={env.userAppUrl}>Return to Strus</a>
          </div>
        </div>
      </main>
    </div>
  );
};
