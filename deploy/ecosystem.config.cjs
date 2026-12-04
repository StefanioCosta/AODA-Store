// AODA Store — PM2.
// O rate limiter e a idempotência em memória exigem um único processo Node.
// Não aumentar `instances` sem migrar o rate limiter para uma store partilhada.
module.exports = {
  apps: [
    {
      name: "aoda-store",
      script: "dist/index.js",
      cwd: __dirname + "/..",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "500M",
      env_file: ".env.local",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
