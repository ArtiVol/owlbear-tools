import { readFileSync } from "fs";
import { resolve } from "path";
import { defineConfig, Plugin } from "vite";
import { Resvg } from "@resvg/resvg-js";
import { allImages } from "./src/svg";

const toPng = (svg: string) => new Resvg(svg).render().asPng();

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

/** Pre-renders every clock image (colour × cells × lit cells) into img/ as PNG. */
function clockImages(): Plugin {
  let base = "/";
  return {
    name: "clock-images",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      const images = new Map(allImages().map((i) => [`${base}${i.path}`, i.svg]));
      server.middlewares.use((req, res, next) => {
        const svg = images.get(req.url?.split("?")[0] ?? "");
        if (svg) {
          res.setHeader("Content-Type", "image/png");
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.end(toPng(svg));
        } else next();
      });
    },
    generateBundle() {
      for (const { path, svg } of allImages()) {
        this.emitFile({ type: "asset", fileName: path, source: toPng(svg) });
      }
    },
  };
}

export default defineConfig({
  plugins: [manifest(), clockImages()],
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
