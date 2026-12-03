import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import styles from "./Input.module.css";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  fullWidth?: boolean;
}

export const Input = React.forwardRef<
  HTMLInputElement,
  InputProps
>(
  (
    {
      className,
      type = "text",
      label,
      error,
      hint,
      fullWidth = true,
      id,
      name,
      ...props
    },
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";
    const inputType = isPassword
      ? showPassword
        ? "text"
        : "password"
      : type;
    const inputId = id ?? name;

    return (
      <div
        className={`${styles.container} ${
          fullWidth ? styles.fullWidth : ""
        }`}
      >
        {label && (
          <label className={styles.label} htmlFor={inputId}>
            {label}
          </label>
        )}

        <div className={styles.wrapper}>
          <input
            ref={ref}
            id={inputId}
            name={name}
            type={inputType}
            className={`${styles.input} ${
              error ? styles.error : ""
            } ${className || ""}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              error && inputId ? `${inputId}-error` : undefined
            }
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className={styles.iconButton}
              aria-label={
                showPassword ? "Hide password" : "Show password"
              }
            >
              {showPassword ? (
                <EyeOff size={18} />
              ) : (
                <Eye size={18} />
              )}
            </button>
          )}
        </div>

        {hint && !error && (
          <p className={styles.hint}>{hint}</p>
        )}

        {error && (
          <p
            className={styles.errorText}
            id={
              inputId ? `${inputId}-error` : undefined
            }
            role="alert"
          >
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
