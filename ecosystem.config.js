/**
 * pm2 process definition for the production CMS.
 *
 * Deliberately NOT `cluster` mode with multiple instances: the rate limiter in
 * src/middlewares/rate-limit.js and the enquiry throttle are both in-memory and
 * per-process, so N workers would mean N× the intended limit. One instance is
 * plenty for this traffic; if it ever needs to scale, back those with Redis first.
 *
 * pm2 does not read .env — Strapi loads it itself via dotenv at boot. Which is
 * also why an edited .env needs `pm2 restart volve-cms --update-env`, not a plain
 * restart (see CLAUDE.md gotcha #7).
 */
module.exports = {
  apps: [
    {
      name: 'volve-cms',
      cwd: __dirname,
      script: 'npm',
      args: 'run start',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
      },
      // Strapi's steady-state footprint is well under this; hitting it means a leak.
      max_memory_restart: '900M',
      autorestart: true,
      // Don't thrash if it's crash-looping on a bad .env — back off instead.
      restart_delay: 4000,
      max_restarts: 10,
      min_uptime: '30s',
      merge_logs: true,
      time: true,
      out_file: './logs/out.log',
      error_file: './logs/error.log',
    },
  ],
};
