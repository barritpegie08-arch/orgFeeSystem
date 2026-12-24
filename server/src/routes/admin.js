// Admin (organization-scoped) routes.
// Mirrors the JAdmin frame of the desktop app:
//   GET    /dashboard       staff count, total collected, enrolled students
//   GET    /fees            fee assessments of this org (search + filters)
//   POST   /fees            Add Student Fee (creates/updates the fee_catalog
//                           template and charges every eligible student)
//   GET    /members         staff accounts of this org
//   POST   /members         Add User & Staff (member + membership + login)
//   DELETE /members/:userId remove a staff account (blocked when still referenced)
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const audit = require('../utils/audit');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

function num(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

// ---------------------------------------------------------------- dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    if (!orgId) return res.status(400).json({ message: 'This account has no organization.' });

    const [[org]] = await pool.execute(
      `SELECT o.org_id, o.org_name, o.org_code, o.description, o.dep_id,
              COALESCE(d.dep_name, 'GENERAL') AS dep_name
         FROM organizations o LEFT JOIN departments d ON d.dep_id = o.dep_id
        WHERE o.org_id = ?`,
      [orgId]
    );

    const [[staff]] = await pool.execute(
      `SELECT COUNT(*) AS n FROM org_memberships om WHERE om.org_id = ? AND om.role <> 'STUDENT'`,
      [orgId]
    );

    const [[collected]] = await pool.execute(
      'SELECT COALESCE(SUM(total_amount),0) AS total FROM payment_receipts WHERE org_id = ?',
      [orgId]
    );

    // Students reachable by this org: department orgs -> that department's
    // students; school-wide orgs (no department) -> all students.
    const [[enrolled]] = await pool.execute(
      `SELECT COUNT(DISTINCT s.student_id) AS n
         FROM students s
         INNER JOIN organizations o ON (o.dep_id IS NULL OR o.dep_id = s.dep_id)
        WHERE o.org_id = ?`,
      [orgId]
    );

    return res.json({
      org,
      staffCount: staff.n,
      totalCollected: collected.total || 0,
      enrolledStudents: enrolled.n,
    });
  } catch (err) {
    console.error('[admin/dashboard]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- fees list
router.get('/fees', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const search = (req.query.search || '').trim();
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const academicId = await ay.findAcademicId(year);

    let sql = `
      SELECT fa.assessment_id, s.first_name, s.last_name, s.school_id,
             d.dep_name, fc.fee_name, fa.amount, fa.amount_paid,
             y.school_year AS academic_year, fc.semester
        FROM fee_assessments fa
        INNER JOIN fee_catalog fc      ON fc.fee_id = fa.fee_id
        INNER JOIN students s          ON s.student_id = fa.student_id
        LEFT  JOIN departments d       ON d.dep_id = s.dep_id
        LEFT  JOIN academic_years y    ON y.academic_id = fc.academic_id
       WHERE fc.org_id = ?`;
    const params = [orgId];
    if (search) { sql += ' AND CONCAT(TRIM(s.first_name), \' \', TRIM(s.last_name)) LIKE ?'; params.push(`%${search}%`); }
    if (academicId) { sql += ' AND fc.academic_id = ?'; params.push(academicId); }
    if (semester) { sql += ' AND fc.semester = ?'; params.push(semester); }
    sql += ' ORDER BY fa.assessment_id DESC';
    const [rows] = await pool.execute(sql, params);

    return res.json({
      fees: rows.map((r) => ({
        assessmentId: r.assessment_id,
        studentName: `${String(r.first_name).trim()} ${String(r.last_name).trim()}`.trim(),
        schoolId: r.school_id,
        feeName: r.fee_name,
        department: r.dep_name || '',
        amount: Number(r.amount),
        amountPaid: Number(r.amount_paid),
        status: Number(r.amount_paid) >= Number(r.amount) ? 'paid' : 'unpaid',
        academicYear: r.academic_year || '',
        semester: ay.friendlySemester(r.semester),
      })),
    });
  } catch (err) {
    console.error('[admin/fees]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- add fee
router.post('/fees', async (req, res) => {
  try {
    const feeName = (req.body.feeName || '').trim();
    const amount = Number(req.body.amount);
    const semester = ay.toSemesterValue(req.body.semester);
    const year = (req.body.academicYear || '').trim();

    if (!feeName) return res.status(400).json({ message: 'Fee name is required.' });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Amount must be a positive number.' });
    if (!semester) return res.status(400).json({ message: 'Select a semester.' });
    if (!year) return res.status(400).json({ message: 'Select a school year.' });

    const orgId = req.auth.orgId;
    const academicId = await ay.ensureAcademicId(year);

    // 3NF: the fee definition lives once in fee_catalog; `fee_assessments`
    // stores only each student's assessment. If the template already exists,
    // its official price is kept in sync with what the admin entered.
    const [existing] = await pool.execute(
      'SELECT fee_id FROM fee_catalog WHERE org_id = ? AND academic_id = ? AND fee_name = ? AND semester = ?',
      [orgId, academicId, feeName, semester]
    );
    let feeId;
    if (existing.length > 0) {
      feeId = existing[0].fee_id;
      await pool.execute('UPDATE fee_catalog SET amount = ? WHERE fee_id = ?', [amount, feeId]);
    } else {
      const [ins] = await pool.execute(
        'INSERT INTO fee_catalog (org_id, academic_id, fee_name, amount, semester) VALUES (?,?,?,?,?)',
        [orgId, academicId, feeName, amount, semester]
      );
      feeId = ins.insertId;
    }

    // Charge every eligible student who does not have this fee yet.
    // 'Miscellaneous' may be charged repeatedly (same rule as the desktop app).
    const [result] = await pool.execute(
      `INSERT INTO fee_assessments (fee_id, student_id, amount, amount_paid)
       SELECT ?, s.student_id, ?, 0
         FROM students s
         INNER JOIN organizations o ON o.org_id = ?
        WHERE (o.dep_id IS NULL OR o.dep_id = s.dep_id)
          AND (LOWER(?) = 'miscellaneous' OR NOT EXISTS (
                SELECT 1 FROM fee_assessments fa WHERE fa.student_id = s.student_id AND fa.fee_id = ?))`,
      [feeId, amount, orgId, feeName, feeId]
    );

    const charged = result.affectedRows || 0;
    await audit.record(req, audit.ACTIONS.ADD_FEE, `${feeName} | ${amount.toFixed(2)} | ${year} ${ay.friendlySemester(semester)} | charged to ${charged} student(s)`);
    return res.json({ message: `Fee saved and charged to ${charged} student(s).`, charged });
  } catch (err) {
    console.error('[admin/addFee]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ------------------------------------------------- find a student by school ID
// Used by "Add User & Staff" to preview the student behind an optional
// School ID (same as AdminData.findStudentBySchoolId in the desktop app).
router.get('/students/:schoolId', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT s.student_id, s.school_id, CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS full_name,
              d.dep_name
         FROM students s LEFT JOIN departments d ON d.dep_id = s.dep_id
        WHERE s.school_id = ?`,
      [(req.params.schoolId || '').trim()]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'No student found with that school ID.' });
    return res.json({
      student: { studentId: rows[0].student_id, schoolId: rows[0].school_id, fullName: rows[0].full_name, department: rows[0].dep_name || '' },
    });
  } catch (err) {
    console.error('[admin/findStudent]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- staff accounts
router.get('/members', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const [rows] = await pool.execute(
      `SELECT u.user_id, u.username, u.is_active, m.member_id, m.full_name, om.role
         FROM org_memberships om
         INNER JOIN members m ON m.member_id = om.member_id
         LEFT  JOIN users u   ON u.member_id = m.member_id
        WHERE om.org_id = ? AND om.role <> 'STUDENT'
        ORDER BY m.full_name`,
      [orgId]
    );
    return res.json({
      members: rows.map((r) => ({
        userId: r.user_id,
        memberId: r.member_id,
        fullName: r.full_name,
        username: r.username || '(no account)',
        role: r.role,
        isActive: r.user_id ? !!r.is_active : null,
      })),
    });
  } catch (err) {
    console.error('[admin/members]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.post('/members', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const name = (req.body.name || '').trim();
    const schoolId = (req.body.schoolId || '').trim();
    const role = (req.body.role || '').trim().toUpperCase();
    const username = (req.body.username || '').trim();
    const password = req.body.password || '';

    if (!name) { conn.release(); return res.status(400).json({ message: 'Name is required.' }); }
    if (!username) { conn.release(); return res.status(400).json({ message: 'Username is required.' }); }
    if (!password) { conn.release(); return res.status(400).json({ message: 'Password is required.' }); }
    if (!['ADMIN', 'TREASURER', 'AUDITOR'].includes(role)) {
      conn.release();
      return res.status(400).json({ message: 'Role must be ADMIN, TREASURER or AUDITOR.' });
    }

    const [dup] = await pool.execute('SELECT 1 FROM users WHERE username = ?', [username]);
    if (dup.length > 0) { conn.release(); return res.status(409).json({ message: `Username "${username}" is already taken.` }); }

    let studentId = null;
    if (schoolId) {
      const [found] = await pool.execute('SELECT student_id FROM students WHERE school_id = ?', [schoolId]);
      if (found.length > 0) studentId = found[0].student_id;
    }

    await conn.beginTransaction();
    const [memberRes] = await conn.execute('INSERT INTO members (full_name, student_id) VALUES (?,?)', [name, studentId]);
    await conn.execute('INSERT INTO org_memberships (member_id, org_id, role) VALUES (?,?,?)', [memberRes.insertId, req.auth.orgId, role]);
    await conn.execute('INSERT INTO users (username, password_hash, member_id, is_active) VALUES (?,?,?,1)', [
      username,
      bcrypt.hashSync(password, 10),
      memberRes.insertId,
    ]);
    await conn.commit();
    conn.release();

    await audit.record(req, audit.ACTIONS.ADD_MEMBER, `${username} as ${role} in org #${req.auth.orgId}`);
    return res.json({ message: `Account "${username}" created for ${name}.` });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    conn.release();
    console.error('[admin/addMember]', err);
    return res.status(500).json({ message: 'Could not create account: ' + err.message });
  }
});

router.delete('/members/:userId', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const userId = num(req.params.userId);
    const [rows] = await pool.execute('SELECT member_id, username FROM users WHERE user_id = ?', [userId]);
    if (rows.length === 0) { conn.release(); return res.status(404).json({ message: 'Account not found.' }); }
    const { member_id: memberId, username } = rows[0];

    await conn.beginTransaction();
    await conn.execute('DELETE FROM users WHERE user_id = ?', [userId]);
    await conn.execute('DELETE FROM org_memberships WHERE member_id = ?', [memberId]);
    await conn.execute('DELETE FROM members WHERE member_id = ?', [memberId]);
    await conn.commit();
    conn.release();

    await audit.record(req, audit.ACTIONS.DELETE_MEMBER, `removed account "${username}" (#${userId})`);
    return res.json({ message: `Account "${username}" removed.` });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    conn.release();
    if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1451)) {
      return res.status(409).json({
        message:
          'This member still has records that reference them (for example recorded expenses or receipts). ' +
          'Deactivate the account instead of removing it.',
      });
    }
    console.error('[admin/deleteMember]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
