import crypto from "node:crypto";
import express from "express";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { checkDatabaseHealth, ensureInventorySeed } from "../db";
import { UPLOADS_ROOT } from "../storage";
import { validateServerEnvironment } from "./env";
import { createRateLimiter } from "./rateLimit";
import { buildContentSecurityPolicy } from "./security";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const env = validateServerEnvironment(process.env);
const allowedOrigins = new Set(env.CORS_ALLOWED_ORIGINS);
const rateLimitPerMinute = Number(env.RATE_LIMIT_PER_MINUTE);
const rateLimiter = createRateLimiter({
  maxRequestsPerMinute: Number.isFinite(rateLimitPerMinute) && rateLimitPerMinute > 0 ? rateLimitPerMinute : 500,
});
const contentSecurityPolicy = buildContentSecurityPolicy({
  scriptSrc: env.CSP_SCRIPT_SRC,
  connectSrc: env.CSP_CONNECT_SRC,
});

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
    hasSessionSecret: Boolean(env.SESSION_SECRET),
    uploadsDir: UPLOADS_ROOT,
  });

  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

  app.disable("x-powered-by");
  app.set("trust proxy", Number(env.TRUST_PROXY));
  app.use((req, res, next) => {
    const incomingRequestId = req.headers["x-request-id"];
    const requestId = (Array.isArray(incomingRequestId) ? incomingRequestId[0] : incomingRequestId)?.trim() || crypto.randomUUID();
    res.setHeader("X-Request-Id", requestId);

    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Requested-With,X-Request-Id");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "geolocation=(), camera=(), microphone=()");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      res.setHeader("Content-Security-Policy", contentSecurityPolicy);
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

  app.use("/uploads", express.static(UPLOADS_ROOT, { maxAge: "30d" }));
  app.use("/api/trpc", express.json({ limit: "12mb" }));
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

  if (env.AUTO_SEED_INVENTORY) {
    try {
      await ensureInventorySeed();
      logger.info("[Seed] Catálogo base garantido (idempotente).");
    } catch (error) {
      logger.error("[Seed] Falha ao garantir o catálogo base:", error);
    }
  }

  const port = Number(env.PORT || 3001);
  server.listen(port, "0.0.0.0", () => {
    logger.info(`Server running on http://localhost:${port}/`);
    logger.info("[Server Init] trustProxy:", Number(env.TRUST_PROXY));

    if (!env.DATABASE_URL) {
      logger.warn("DATABASE_URL não configurado");
      logger.warn("Banco de dados indisponível");
    }
  });
}

startServer().catch((error) => {
  logger.error("Failed to start server", error);
  process.exitCode = 1;
});
