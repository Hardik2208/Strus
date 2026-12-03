import React from "react";
import { useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";

export const AdminNotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const status = useAdminAuthStore((state) => state.status);
  const destination = status === "authenticated" ? "/" : "/login";

  return (
    <main
      style={{
        display: "grid",
        placeItems: "center",
        minHeight: "100vh",
        padding: "var(--space-24)",
        backgroundColor: "var(--color-bg)",
      }}
    >
      <Card
        style={{
          maxWidth: "480px",
          textAlign: "center",
          padding: "var(--space-40)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            display: "grid",
            placeItems: "center",
            width: "52px",
            height: "52px",
            margin: "0 auto var(--space-16)",
            borderRadius: "var(--radius-lg)",
            backgroundColor: "var(--color-surface-subtle)",
            color: "var(--color-text-secondary)",
          }}
        >
          <Compass size={24} />
        </div>

        <h1 style={{ fontSize: "var(--text-2xl)" }}>
          Page not found
        </h1>

        <p
          style={{
            marginTop: "var(--space-8)",
            color: "var(--color-text-secondary)",
            fontSize: "var(--text-sm)",
          }}
        >
          This console route does not exist.
        </p>

        <Button
          style={{ marginTop: "var(--space-24)" }}
          onClick={() => navigate(destination)}
        >
          {status === "authenticated"
            ? "Back to dashboard"
            : "Go to sign in"}
        </Button>
      </Card>
    </main>
  );
};
