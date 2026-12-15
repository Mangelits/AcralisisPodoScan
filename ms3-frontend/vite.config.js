import { defineConfig } from "vite";

// En desarrollo (`npm run dev`) /api se redirige al orquestador local, igual que hace nginx
// en el contenedor de producción.
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: { "/api": process.env.API_PROXY_TARGET || "http://localhost:8000" },
  },
});
