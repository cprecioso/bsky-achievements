import { varlockVitePlugin } from "@varlock/vite-integration";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [varlockVitePlugin({ ssrInjectMode: "resolved-env" }), nitro()],
});
