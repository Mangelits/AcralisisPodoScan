import { defineConfig } from "vite";

// Desarrollo (`npm run dev`) en el puerto 5174 para no chocar con el contenedor (5173).
// /api se redirige al orquestador local, igual que hace nginx en el contenedor.
// Sin backend: abre http://localhost:5174/?demo (respuestas simuladas).
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5174,
    strictPort: true,
    proxy: { "/api": process.env.API_PROXY_TARGET || "http://localhost:8000" },
  },
});
