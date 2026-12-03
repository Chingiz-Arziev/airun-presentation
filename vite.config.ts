import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Сборка — один index.html со всем внутри (шрифт, звук, логотип):
// открывается двойным щелчком с флешки, без сервера и без интернета.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  server: { port: 5178 },
  // Своя пустая конфигурация PostCSS: Vite ищет конфиг и в папках выше,
  // и чужой (например, Tailwind соседнего проекта) сломал бы сборку.
  css: { postcss: { plugins: [] } },
  build: { assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 5000 },
});
