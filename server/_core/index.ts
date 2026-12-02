import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { checkDatabaseHealth } from "../db";
import { validateServerEnvironment } from "./env";
import { createRateLimiter } from "./rateLimit";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const env = validateServerEnvironment(process.env);
const allowedOrigins = new Set(env.CORS_ALLOWED_ORIGINS);
const rateLimiter = createRateLimiter({ maxRequestsPerMinute: Number(env.RATE_LIMIT_PER_MINUTE || 500) });

const logger = {
  info: (...args: unknown[]) => console.log("[server]", ...args),
  warn: (...args: unknown[]) => console.warn("[server]", ...args),
  error: (...args: unknown[]) => console.error("[server]", ...args),
};

async function startServer() {
  const app = express();
  const server = createServer(app);
  const isProduction = env.NODE_ENV === "production";

  logger.info("[Server Init]", {
    isProduction,
    hasDatabaseUrl: Boolean(env.DATABASE_URL),
    hasSupabaseUrl: Boolean(env.SUPABASE_URL),
    hasServiceRoleKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
  });

  app.disable("x-powered-by");
  app.set("trust proxy", Number(env.TRUST_PROXY || 1));
  app.use((req, res, next) => {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
    }
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Requested-With");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "geolocation=(), camera=(), microphone=()");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https:; media-src 'self' https:; worker-src 'self' blob:",
      );
    }

    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }

    if (req.path === "/api/health") {
      next();
      return;
    }

    const now = Date.now();
    const result = rateLimiter(req, now);

    if (!result.allowed) {
      res.setHeader("Retry-After", String(Math.ceil(result.retryAfterMs / 1000)));
      res.status(429).json({ message: "Muitas requisições em pouco tempo. Tenta novamente dentro de um minuto." });
      return;
    }

    next();
  });

  app.get("/api/health", async (_req, res) => {
    try {
      const health = await checkDatabaseHealth();
      if (health.ok) {
        res.status(200).json({
          status: "ok",
          timestamp: new Date().toISOString(),
          database: "connected",
        });
      } else {
        res.status(503).json({
          status: "degraded",
          timestamp: new Date().toISOString(),
          database: "disconnected",
          error: health.error,
        });
      }
    } catch (error) {
      res.status(503).json({
        status: "error",
        timestamp: new Date().toISOString(),
        database: "disconnected",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.use("/api/trpc", (req, res, next) => {
    const isProofUpload = req.originalUrl.includes("orders.uploadProof");
    const parser = express.json({ limit: isProofUpload ? "8mb" : "12mb" });
    parser(req, res, next);
  });
  app.use("/api/trpc", express.urlencoded({ extended: true, limit: "8mb" }));
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

  if (isProduction) {
    const staticPath = path.resolve(__dirname, "public");
    app.use(express.static(staticPath));
    app.get("*", (_req, res) => res.sendFile(path.join(staticPath, "index.html")));
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const port = Number(env.PORT || 3001);
  server.listen(port, "0.0.0.0", () => {
    logger.info(`Server running on http://localhost:${port}/`);

    if (!env.DATABASE_URL) {
      logger.warn("DATABASE_URL não configurado");
      logger.warn("Banco de dados indisponível");
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY) {
      logger.warn("SUPABASE_SERVICE_ROLE_KEY não configurado");
      logger.warn("Admin operations will not work");
    }
  });
}

startServer().catch((error) => {
  logger.error("Failed to start server", error);
  process.exitCode = 1;
});
