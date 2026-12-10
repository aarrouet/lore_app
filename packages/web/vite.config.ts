import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// LORE_API_URL lets browser tests point at their own server with a throwaway worlds folder.
const api = process.env.LORE_API_URL ?? "http://127.0.0.1:3001";

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", proxy: { "/api": api } },
});
