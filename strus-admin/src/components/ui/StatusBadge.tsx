import React from "react";

import styles from "./StatusBadge.module.css";

export type StatusBadgeTone =
  | "success"
  | "warning"
  | "danger"
  | "neutral"
  | "info";

export interface StatusBadgeProps {
  tone?: StatusBadgeTone;
  children: React.ReactNode;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone = "neutral",
  children,
}) => (
  <span className={`${styles.badge} ${styles[tone]}`}>
    <span className={styles.dot} aria-hidden="true" />
    {children}
  </span>
);
