import path from "path"
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
  test: {
    // jsdom, not node: component tests need a DOM. The pure-logic suites are
    // indifferent to it, so one environment covers both.
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    alias: {
      "@shared/": path.resolve(__dirname, "./shared/"),
      "@/": path.resolve(__dirname, "./src/"),
    },
  },
})