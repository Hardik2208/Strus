import React from "react";
import { AlertTriangle } from "lucide-react";

import { Button } from "./Button";
import { Card } from "./Card";

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = "Could not load the admin console",
  message,
  onRetry,
  retrying = false,
}) => (
  <Card
    role="alert"
    style={{
      maxWidth: "560px",
      margin: "10vh auto 0",
      textAlign: "center",
    }}
  >
    <div
      aria-hidden="true"
      style={{
        width: "48px",
        height: "48px",
        margin: "0 auto var(--space-16)",
        display: "grid",
        placeItems: "center",
        borderRadius: "var(--radius-full)",
        backgroundColor: "var(--color-warning-light)",
        color: "var(--color-warning-hover)",
      }}
    >
      <AlertTriangle size={22} />
    </div>

    <h2 style={{ marginBottom: "var(--space-8)" }}>{title}</h2>

    <p
      style={{
        color: "var(--color-text-secondary)",
        fontSize: "var(--text-sm)",
        marginBottom: "var(--space-24)",
      }}
    >
      {message}
    </p>

    {onRetry && (
      <Button onClick={onRetry} disabled={retrying}>
        {retrying ? "Retrying…" : "Try again"}
      </Button>
    )}
  </Card>
);
