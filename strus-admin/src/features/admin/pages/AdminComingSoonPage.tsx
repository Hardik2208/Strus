import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Clock3 } from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import {
  getNavigationItem,
  type AdminNavigationKey,
} from "../../navigation/admin-navigation";
import styles from "./AdminComingSoonPage.module.css";

export interface AdminComingSoonPageProps {
  section: AdminNavigationKey;
}

export const AdminComingSoonPage: React.FC<
  AdminComingSoonPageProps
> = ({ section }) => {
  const navigate = useNavigate();
  const item = getNavigationItem(section);

  if (!item) {
    return null;
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title={item.label}
        description={item.description}
      />

      <Card className={styles.card}>
        <div className={styles.icon} aria-hidden="true">
          <Clock3 size={24} />
        </div>

        <p className={styles.eyebrow}>Coming in a future phase</p>
        <h2>{item.label} is not available yet</h2>

        <p className={styles.copy}>
          This console shell is ready, but this section needs
          backend endpoints and module-level permissions that are
          not available yet. It will be enabled in a future phase.
        </p>

        <p className={styles.copy}>
          No placeholder records or fabricated platform data are
          shown here.
        </p>

        <Button
          variant="outline"
          style={{ marginTop: "var(--space-24)" }}
          onClick={() => navigate("/")}
        >
          <ArrowLeft size={16} />
          Back to dashboard
        </Button>
      </Card>
    </div>
  );
};
