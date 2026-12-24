// JWT authentication middleware.
// The signed-in session is a JWT stored in an httpOnly cookie set by
// POST /api/auth/login. The "Authorization: Bearer <token>" header is still
// accepted as a fallback (e.g. API testing tools).
//   requireAuth      -> verifies the token and attaches it to req.auth.
//   requireRole(...) -> additionally rejects users whose role is not allowed.
const jwt = require('jsonwebtoken');
const config = require('../config');

function readToken(req) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
  return (req.cookies && req.cookies[config.sessionCookieName]) || bearer || null;
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not signed in.' });
  }
  try {
    req.auth = jwt.verify(token, config.jwtSecret);
    return next();
  } catch {
    return res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'You do not have access to this feature.' });
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole };
