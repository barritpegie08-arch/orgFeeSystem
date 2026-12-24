// "Me" page endpoints — the signed-in user's own profile.
// GET  /api/me           profile info (member + login + student record)
// PUT  /api/me           edit own profile (name, email, phone, bio, avatar color;
//                        students can also edit first/last name + section)
// PUT  /api/me/password  change own password (verifies the old one, audit-logged)
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const audit = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT u.user_id, u.username, u.must_change_password, u.created_at AS joined,
              m.member_id, m.full_name, m.email, m.phone, m.bio, m.avatar_color,
              om.role, o.org_id, o.org_name, o.org_code,
              s.student_id, s.school_id, s.first_name, s.last_name, s.section,
              d.dep_name
         FROM users u
         INNER JOIN members m          ON m.member_id = u.member_id
         LEFT  JOIN org_memberships om ON om.member_id = m.member_id
         LEFT  JOIN organizations o    ON o.org_id = om.org_id
         LEFT  JOIN students s         ON s.student_id = m.student_id
         LEFT  JOIN departments d      ON d.dep_id = s.dep_id
        WHERE u.user_id = ?
        ORDER BY om.membership_id
        LIMIT 1`,
      [req.auth.uid]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'Account not found.' });
    const r = rows[0];
    return res.json({
      user: {
        userId: r.user_id,
        username: r.username,
        role: r.role,
        orgId: r.org_id,
        orgName: r.org_name,
        orgCode: r.org_code,
        mustChangePassword: !!r.must_change_password,
        joined: r.joined,
      },
      profile: {
        fullName: r.full_name,
        email: r.email,
        phone: r.phone,
        bio: r.bio,
        avatarColor: r.avatar_color || '#0e7490',
      },
      student: r.student_id
        ? {
            studentId: r.student_id,
            schoolId: r.school_id,
            firstName: r.first_name,
            lastName: r.last_name,
            section: r.section,
            department: r.dep_name,
          }
        : null,
    });
  } catch (err) {
    console.error('[me]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.put('/', async (req, res) => {
  try {
    const b = req.body || {};
    const fullName = (b.fullName || '').trim();
    if (!fullName) return res.status(400).json({ message: 'Full name is required.' });

    const email = (b.email || '').trim() || null;
    const phone = (b.phone || '').trim() || null;
    const bio = (b.bio || '').trim() || null;
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(b.avatarColor || '') ? b.avatarColor : null;

    await pool.execute(
      'UPDATE members SET full_name = ?, email = ?, phone = ?, bio = ?, avatar_color = COALESCE(?, avatar_color) WHERE member_id = ?',
      [fullName.slice(0, 80), email, phone, bio, avatarColor, req.auth.memberId]
    );

    // Students may also edit their own academic record fields.
    if (req.auth.role === 'STUDENT' && req.auth.studentId) {
      const firstName = (b.student?.firstName || '').trim();
      const lastName = (b.student?.lastName || '').trim();
      const section = (b.student?.section || '').trim() || null;
      if (firstName && lastName) {
        await pool.execute('UPDATE students SET first_name = ?, last_name = ?, section = ? WHERE student_id = ?', [
          firstName.slice(0, 50),
          lastName.slice(0, 50),
          section,
          req.auth.studentId,
        ]);
      }
    }

    await audit.record(req, audit.ACTIONS.PROFILE_UPDATE || 'PROFILE_UPDATE', 'self-service profile update');
    return res.json({ message: 'Profile updated.' });
  } catch (err) {
    console.error('[me/update]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.put('/password', async (req, res) => {
  try {
    const oldPw = req.body.oldPassword || '';
    const newPw = req.body.newPassword || '';

    if (!oldPw || !newPw) return res.status(400).json({ message: 'Fill in all password fields.' });
    if (newPw.length < 4) return res.status(400).json({ message: 'New password must be at least 4 characters.' });
    if (newPw === oldPw) return res.status(400).json({ message: 'New password must be different from the old one.' });

    const [rows] = await pool.execute('SELECT password_hash FROM users WHERE user_id = ?', [req.auth.uid]);
    if (rows.length === 0) return res.status(404).json({ message: 'Account not found.' });
    if (!bcrypt.compareSync(oldPw, rows[0].password_hash)) {
      return res.status(400).json({ message: 'Old password is incorrect.' });
    }

    await pool.execute('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE user_id = ?', [
      bcrypt.hashSync(newPw, 10),
      req.auth.uid,
    ]);

    await audit.record(req, audit.ACTIONS.PASSWORD_CHANGE, 'self-service change');
    return res.json({ message: 'Password updated successfully.', mustChangePassword: false });
  } catch (err) {
    console.error('[me/password]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
