import React from "react";

export const RouteLoading: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      minHeight: "40vh",
      display: "grid",
      placeItems: "center",
      fontSize: "0.875rem",
      opacity: 0.7,
    }}
  >
    Loading…
  </div>
);
