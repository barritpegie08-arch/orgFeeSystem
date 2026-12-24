// OrgFeeSystem Web — Express API entry point.
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const config = require('./config');
const pool = require('./db');
const { requireAuth } = require('./middleware/auth');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
// CORS: the browser app normally talks to the API through the same nginx /
// Vite proxy (same origin), so we allow:
//   1. requests with no Origin header (curl, health checks),
//   2. the configured dev origins (CLIENT_ORIGINS, e.g. http://localhost:5173),
//   3. "same-origin" requests whose Origin matches the Host the client used —
//      this is what a login POST looks like when it passes through the proxy.
// Anything else simply gets no CORS approval (foreign sites are blocked by
// the browser), instead of throwing a 500 that breaks same-origin calls.
app.use(
  cors(function (req, callback) {
    const origin = req.headers.origin || '';
    const host = req.headers.host || '';
    const sameOrigin =
      origin && host && (origin === `http://${host}` || origin === `https://${host}`);
    if (!origin || sameOrigin || config.clientOrigins.includes(origin)) {
      return callback(null, { origin: true, credentials: true });
    }
    console.log(`[cors] rejected cross-origin request from ${origin}`);
    return callback(null, { origin: false });
  })
);

// Tiny request log to help beginners see what is happening.
app.use((req, _res, next) => {
  if (req.path.startsWith('/api')) console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ ok: true, db: 'up' });
  } catch (err) {
    return res.status(500).json({ ok: true, db: 'down', error: err.message });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/me', require('./routes/me'));
app.use('/api/meta', require('./routes/meta'));
app.use('/api/superadmin', require('./routes/superadmin'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/treasurer', require('./routes/treasurer'));
app.use('/api/auditor', require('./routes/auditor'));
app.use('/api/student', require('./routes/student'));

// 404 for unknown API paths + central error handler.
app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found.' }));
app.use((err, _req, res, _next) => {
  console.error('[error]', err.message);
  res.status(err.status || 500).json({ message: err.message || 'Server error.' });
});

app.listen(config.port, () => {
  console.log(`OrgFeeSystem API listening on http://localhost:${config.port}`);
  console.log(`Database: ${config.db.database} @ ${config.db.host}:${config.db.port}`);
});
