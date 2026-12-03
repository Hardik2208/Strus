import React from "react";

import styles from "./RouteLoading.module.css";

export const RouteLoading: React.FC = () => (
  <div
    className={styles.loading}
    role="status"
    aria-live="polite"
  >
    <span className={styles.spinner} aria-hidden="true" />
    Checking access…
  </div>
);
