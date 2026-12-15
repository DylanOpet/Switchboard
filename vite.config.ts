import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { tsconfigPaths: true },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "motion",
              test: /node_modules[\\/](framer-motion|motion|motion-dom|motion-utils)[\\/]/,
            },
          ],
        },
      },
    },
  },
  // Credentials belong exclusively to the native OS vault.
  envDir: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    // Windows directory watchers can hold the extracted NSIS payload open
    // while the release verifier renames it into its versioned folder.
    watch: {
      ignored: [
        "**/src-tauri/**",
        "**/.qa/**",
        "**/releases/**",
        "**/artifacts/**",
      ],
    },
  },
  clearScreen: false,
});
