// POST /api/auth/login
// Same login flow as the desktop JLogin screen:
//   deactivated user  -> blocked
//   deactivated org   -> blocked
//   wrong password    -> failed
//   superadmin fallback account -> SUPERADMIN session (audit-logged)
//   must_change_password flag is returned so the web app can force the
//   "change password" screen on first login (students default to "password").
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const config = require('../config');
const audit = require('../utils/audit');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: `${config.jwtExpiresHours}h` });
}

// Stores the JWT in an httpOnly cookie: the browser sends it automatically on
// every request, and JavaScript (XSS) cannot read or steal it.
function setSessionCookie(res, token) {
  res.cookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.jwtExpiresHours * 60 * 60 * 1000,
    path: '/',
  });
}

router.post('/login', async (req, res) => {
  const username = (req.body.username || '').trim();
  const password = req.body.password || '';

  if (!username || !password) {
    return res.status(400).json({ message: 'Please fill in both fields.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT u.user_id, u.password_hash, u.is_active, u.must_change_password,
              m.member_id, m.full_name, m.student_id,
              om.role, o.org_id, o.org_name, o.org_code, o.dep_id AS org_dep_id, o.is_active AS org_active
         FROM users u
         INNER JOIN members m          ON m.member_id = u.member_id
         LEFT  JOIN org_memberships om ON om.member_id = m.member_id
         LEFT  JOIN organizations o    ON o.org_id = om.org_id
        WHERE u.username = ?
        ORDER BY om.membership_id
        LIMIT 1`,
      [username]
    );

    if (rows.length === 0) {
      // Super Administrator fallback (same idea as the desktop app).
      if (username === config.superadmin.username && password === config.superadmin.password) {
        const payload = { uid: 0, username, role: 'SUPERADMIN', orgId: null, orgCode: '', memberId: null, studentId: null };
        await audit.recordExplicit(
          { username, role: 'SUPERADMIN', orgId: null, orgCode: '' },
          audit.ACTIONS.FALLBACK_LOGIN,
          'built-in administrator fallback'
        );
        setSessionCookie(res, signToken(payload));
        return res.json({ mustChangePassword: false, user: payloadToUser(payload, 'Administrator') });
      }
      await audit.recordExplicit({ username }, audit.ACTIONS.LOGIN_FAILED, 'username not found');
      return res.status(401).json({ message: 'Username not found!' });
    }

    const u = rows[0];

    if (!u.is_active) {
      await audit.recordExplicit({ username }, audit.ACTIONS.LOGIN_BLOCKED, 'account is deactivated');
      return res.status(403).json({ message: 'This user has been deactivated. Ask the Super Administrator to activate your account.' });
    }

    const orgId = u.org_id || null;
    if (orgId && !u.org_active) {
      await audit.recordExplicit({ username, orgId, orgCode: u.org_code }, audit.ACTIONS.LOGIN_BLOCKED, 'organization is deactivated');
      return res.status(403).json({
        message: `The organization "${u.org_name}" is currently deactivated. Ask the Super Administrator to reactivate it.`,
      });
    }

    if (!bcrypt.compareSync(password, u.password_hash)) {
      await audit.recordExplicit({ username, role: u.role, orgId, orgCode: u.org_code }, audit.ACTIONS.LOGIN_FAILED, 'wrong password');
      return res.status(401).json({ message: 'Wrong credentials.' });
    }

    const payload = {
      uid: u.user_id,
      username,
      role: u.role,
      orgId: orgId || null,
      orgCode: u.org_code || '',
      memberId: u.member_id,
      studentId: u.student_id || null,
    };

    await audit.recordExplicit(
      { username, role: u.role, orgId, orgCode: u.org_code },
      audit.ACTIONS.LOGIN,
      `user_id=${u.user_id}`
    );

    setSessionCookie(res, signToken(payload));
    return res.json({
      mustChangePassword: !!u.must_change_password,
      user: payloadToUser(payload, u.full_name, u.org_name, u.org_dep_id),
    });
  } catch (err) {
    console.error('[auth/login]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// Re-validate the session cookie (used when the React app reloads).
// Returns the same user shape as /api/me so the client can restore its state.
router.get('/session', requireAuth, async (req, res) => {
  // Built-in superadmin fallback has no DB row — the token payload is enough.
  if (req.auth.uid === 0) {
    return res.json({ user: payloadToUser(req.auth, 'Administrator') });
  }
  try {
    const [rows] = await pool.execute(
      `SELECT u.must_change_password, m.full_name,
              om.role, o.org_name, o.dep_id AS org_dep_id
         FROM users u
         INNER JOIN members m          ON m.member_id = u.member_id
         LEFT  JOIN org_memberships om ON om.member_id = m.member_id
         LEFT  JOIN organizations o    ON o.org_id = om.org_id
        WHERE u.user_id = ?
        ORDER BY om.membership_id
        LIMIT 1`,
      [req.auth.uid]
    );
    if (rows.length === 0) {
      return res.json({ user: payloadToUser(req.auth, req.auth.username) });
    }
    const r = rows[0];
    const user = payloadToUser(req.auth, r.full_name, r.org_name, r.org_dep_id);
    user.role = r.role || user.role; // use the current membership role
    user.mustChangePassword = !!r.must_change_password;
    return res.json({ user });
  } catch (err) {
    console.error('[auth/session]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// Sign out: invalidate the session cookie (audit-logged best-effort).
router.post('/logout', requireAuth, async (req, res) => {
  await audit.record(req, audit.ACTIONS.LOGOUT, 'user signed out');
  res.clearCookie(config.sessionCookieName, { path: '/' });
  return res.json({ message: 'Signed out.' });
});

function payloadToUser(payload, fullName, orgName, orgDepId) {
  return {
    userId: payload.uid,
    username: payload.username,
    role: payload.role,
    orgId: payload.orgId,
    orgCode: payload.orgCode,
    memberId: payload.memberId,
    studentId: payload.studentId,
    fullName,
    orgName: orgName || null,
    orgDepId: orgDepId ?? null,
  };
}

module.exports = router;
