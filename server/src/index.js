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
app.use(
  cors({
    origin(origin, cb) {
      // Allow same-origin/no-origin (curl, nginx proxy) and configured dev origins.
      if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'));
    },
    credentials: true, // allow the session cookie on cross-origin dev calls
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
