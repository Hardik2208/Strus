import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The admin application is deployed independently from the user application.
// VITE_API_BASE_URL points at the shared Strus backend.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
  },
  preview: {
    port: 4174,
    strictPort: true,
  },
});
