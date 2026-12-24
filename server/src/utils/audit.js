// Best-effort audit trail writer (same behaviour as the desktop app's
// AuditLog class): a failed audit write must never break the business action.
const pool = require('../db');

// Canonical action codes stored in audit_log.action
const ACTIONS = {
  LOGIN: 'LOGIN',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGIN_BLOCKED: 'LOGIN_BLOCKED',
  FALLBACK_LOGIN: 'FALLBACK_LOGIN',
  LOGOUT: 'LOGOUT',
  ADD_FEE: 'ADD_FEE',
  RECORD_PAYMENT: 'RECORD_PAYMENT',
  RECORD_EXPENSE: 'RECORD_EXPENSE',
  ADD_STUDENT: 'ADD_STUDENT',
  ADD_MEMBER: 'ADD_MEMBER',
  DELETE_MEMBER: 'DELETE_MEMBER',
  ADD_ORGANIZATION: 'ADD_ORGANIZATION',
  ORG_STATUS: 'ORG_STATUS',
  USER_STATUS: 'USER_STATUS',
  PASSWORD_CHANGE: 'PASSWORD_CHANGE',
  PROFILE_UPDATE: 'PROFILE_UPDATE',
};

function clean(value, max) {
  if (value === null || value === undefined) return null;
  const v = String(value).trim();
  if (!v) return null;
  return v.length <= max ? v : v.slice(0, max - 3) + '...';
}

/**
 * Records an action performed by the signed-in account (from req.auth).
 * Never throws — errors are only printed to the server log.
 */
async function record(req, action, details) {
  const a = (req && req.auth) || {};
  try {
    await pool.execute(
      'INSERT INTO audit_log (actor_username, actor_role, org_id, org_code, action, details) VALUES (?,?,?,?,?,?)',
      [clean(a.username, 50), clean(a.role, 20), a.orgId > 0 ? a.orgId : null, clean(a.orgCode, 20), clean(action, 50), clean(details, 500)]
    );
  } catch (err) {
    console.error(`[audit] could not record ${action}:`, err.message);
  }
}

/**
 * Records an action with an explicit actor — used before/without a session,
 * e.g. login attempts that never reached Session.login() in the desktop app.
 */
async function recordExplicit({ username = null, role = null, orgId = null, orgCode = null }, action, details) {
  try {
    await pool.execute(
      'INSERT INTO audit_log (actor_username, actor_role, org_id, org_code, action, details) VALUES (?,?,?,?,?,?)',
      [clean(username, 50), clean(role, 20), orgId > 0 ? orgId : null, clean(orgCode, 20), clean(action, 50), clean(details, 500)]
    );
  } catch (err) {
    console.error(`[audit] could not record ${action}:`, err.message);
  }
}

module.exports = { ACTIONS, record, recordExplicit };
