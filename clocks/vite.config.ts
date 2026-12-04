import { readFileSync } from "fs";
import { resolve } from "path";
import { defineConfig, Plugin } from "vite";

/**
 * Serves / emits manifest.json with paths prefixed by Vite's `base`,
 * so the same code works on localhost ("/") and on GitHub Pages
 * ("/owlbear-tools/clocks/", passed as `vite build --base=...`).
 */
function manifest(): Plugin {
  let base = "/";
  const render = () =>
    readFileSync(resolve(__dirname, "manifest.template.json"), "utf8").replaceAll("%BASE%", base);
  return {
    name: "obr-manifest",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] === `${base}manifest.json`) {
          res.setHeader("Content-Type", "application/json");
          res.end(render());
        } else next();
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "manifest.json", source: render() });
    },
  };
}

export default defineConfig({
  plugins: [manifest()],
  server: {
    // Owlbear Rodeo loads the extension from its own origin
    cors: { origin: "https://www.owlbear.rodeo" },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        menu: resolve(__dirname, "menu.html"),
        background: resolve(__dirname, "background.html"),
      },
    },
  },
});
