import { defineConfig } from "nitro";

export default defineConfig({
  serverDir: "./src/server",
  experimental: {
    tasks: true,
  },
});
