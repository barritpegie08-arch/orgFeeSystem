// Central configuration loaded from environment variables (.env in development).
require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'school_org_3nf',
  },
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresHours: parseInt(process.env.JWT_EXPIRES_HOURS || '12', 10),
  // Session cookie that carries the JWT (httpOnly — JavaScript cannot read it).
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'ofs_session',
  // Set COOKIE_SECURE=true when serving over HTTPS (production).
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  superadmin: {
    username: process.env.SUPERADMIN_USERNAME || 'administrator',
    password: process.env.SUPERADMIN_PASSWORD || 'admin123',
  },
  clientOrigins: (process.env.CLIENT_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

if (config.jwtSecret === 'dev-only-secret-change-me') {
  console.warn('[config] WARNING: using the default JWT_SECRET. Set JWT_SECRET in .env before real use.');
}

module.exports = config;
