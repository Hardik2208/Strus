import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";

import { Card } from "../../../components/ui/Card";
import { Input } from "../../../components/ui/Input";
import { Button } from "../../../components/ui/Button";
import { authService } from "../services/auth.service";
import { AUTH_ERROR_CODES, mapAuthError } from "../../../lib/api/api-error";
import styles from "./RegisterPage.module.css";

const schema = z.object({
  email: z.string().min(1, "Email is required").email("Invalid email address"),
});

export const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: any) => {
    try {
      await authService.forgotPassword(data.email);

      // The backend uses the same response for known and unknown accounts, so
      // success wording does not leak account existence.
      toast.success("If an account exists, a verification code has been sent.");
      navigate("/verify-forgot-password", { state: { email: data.email } });
    } catch (error: any) {
      const code = error?.code as string | undefined;

      toast.error(
        code === AUTH_ERROR_CODES.RATE_LIMITED
          ? mapAuthError(code)
          : "Could not send a verification code. Please try again."
      );
    }
  };

  return (
    <Card>
      <h2 className={styles.title}>Forgot your password?</h2>
      <p className={styles.subtitle}>Enter your email and we'll send you a verification code.</p>

      <form className={styles.form} onSubmit={handleSubmit(onSubmit)}>
        <Input label="Email" error={errors.email?.message as string} {...register("email")} />
        <Button type="submit" disabled={isSubmitting} fullWidth>Send Code</Button>
      </form>
      
      <div className={styles.footer}>
        <Link to="/login" className={styles.link}>Back to sign in</Link>
      </div>
    </Card>
  );
};
