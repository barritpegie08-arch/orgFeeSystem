// Super Admin routes — global scope (not tied to one organization).
// Mirrors every SuperAdmin frame tab of the desktop app:
//   GET  /overview              dashboard cards + org summary (with filters)
//   PUT  /orgs/:orgId/status    deactivate / reactivate an organization
//   GET  /accounts              all member accounts (with filters)
//   PUT  /accounts/password     reset an account password
//   PUT  /accounts/:username/status   activate / deactivate an account
//   GET  /transactions          all payment lines (with filters) + total
//   GET  /expenses              all expense lines (with filters) + total
//   GET  /departments | POST /departments
//   GET  /organizations | POST /organizations
//   POST /students              enroll a student (+ auto-created login + auto fees)
//   POST /members               create a staff member account
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const audit = require('../utils/audit');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth, requireRole('SUPERADMIN'));

// ---------------------------------------------------------------- helpers
function num(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

async function resolveAcademicId(year) {
  return ay.findAcademicId(year);
}

// ---------------------------------------------------------------- overview
router.get('/overview', async (req, res) => {
  try {
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const month = (req.query.month || '').trim();
    const week = (req.query.week || '').trim();
    const day = (req.query.day || '').trim();
    const academicId = await resolveAcademicId(year);

    // --- user counters (never filtered — same as desktop) ---
    const [[userCounts]] = await pool.query(
      `SELECT COUNT(*) AS total,
              SUM(is_active = 1) AS active,
              SUM(is_active = 0) AS deactivated
         FROM users`
    );

    // --- overall collection ---
    let colSql = 'SELECT COALESCE(SUM(r.total_amount),0) AS total FROM payment_receipts r WHERE 1=1';
    const colParams = [];
    if (academicId) { colSql += ' AND r.academic_id = ?'; colParams.push(academicId); }
    if (semester) {
      colSql += ` AND EXISTS (SELECT 1 FROM receipt_items ri
                   INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
                   INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
                  WHERE ri.receipt_id = r.receipt_id AND fc.semester = ?)`;
      colParams.push(semester);
    }
    if (month) { colSql += " AND DATE_FORMAT(r.payment_date, '%Y-%m') = ?"; colParams.push(month); }
    if (week) { colSql += " AND DATE_FORMAT(r.payment_date, '%x-W%v') = ?"; colParams.push(week); }
    if (day) { colSql += ' AND DATE(r.payment_date) = ?'; colParams.push(day); }
    const [[colRow]] = await pool.execute(colSql, colParams);

    // --- per-organization collected summary ---
    let orgSql = `
      SELECT o.org_id, o.org_name, o.org_code, o.is_active,
             COALESCE(d.dep_name, 'GENERAL') AS dep_name,
             COALESCE((
               SELECT SUM(ri.amount_paid)
                 FROM receipt_items ri
                 INNER JOIN payment_receipts r ON r.receipt_id = ri.receipt_id
                 INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
                 INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
                WHERE r.org_id = o.org_id`;
    const orgParams = [];
    if (academicId) { orgSql += ' AND r.academic_id = ?'; orgParams.push(academicId); }
    if (semester) { orgSql += ' AND fc.semester = ?'; orgParams.push(semester); }
    if (month) { orgSql += " AND DATE_FORMAT(r.payment_date, '%Y-%m') = ?"; orgParams.push(month); }
    if (week) { orgSql += " AND DATE_FORMAT(r.payment_date, '%x-W%v') = ?"; orgParams.push(week); }
    if (day) { orgSql += ' AND DATE(r.payment_date) = ?'; orgParams.push(day); }
    orgSql += `
             ), 0) AS collected
        FROM organizations o
        LEFT JOIN departments d ON d.dep_id = o.dep_id
       ORDER BY o.org_id`;
    const [orgRows] = await pool.execute(orgSql, orgParams);

    return res.json({
      users: {
        total: userCounts.total || 0,
        active: userCounts.active || 0,
        deactivated: userCounts.deactivated || 0,
      },
      overallCollection: colRow.total || 0,
      organizations: orgRows,
    });
  } catch (err) {
    console.error('[superadmin/overview]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ------------------------------------------------------- org activate/deactivate
router.put('/orgs/:orgId/status', async (req, res) => {
  try {
    const orgId = num(req.params.orgId);
    const isActive = req.body.isActive ? 1 : 0;
    const [result] = await pool.execute('UPDATE organizations SET is_active = ? WHERE org_id = ?', [isActive, orgId]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Organization not found.' });
    await audit.record(req, audit.ACTIONS.ORG_STATUS, `organization #${orgId} ${isActive ? 'activated' : 'deactivated'}`);
    return res.json({ message: `Organization ${isActive ? 'activated' : 'deactivated'}.` });
  } catch (err) {
    console.error('[superadmin/orgStatus]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- accounts
router.get('/accounts', async (req, res) => {
  try {
    const org = (req.query.org || '').trim();
    const role = (req.query.role || '').trim();
    const search = (req.query.search || '').trim();

    let sql = `
      SELECT u.user_id, u.username, u.is_active,
             m.member_id, m.full_name,
             om.role, o.org_name
        FROM org_memberships om
        INNER JOIN members m       ON m.member_id = om.member_id
        LEFT  JOIN organizations o ON o.org_id = om.org_id
        LEFT  JOIN users u         ON u.member_id = m.member_id
       WHERE om.role <> 'STUDENT'`;
    const params = [];
    if (org) { sql += ' AND o.org_name = ?'; params.push(org); }
    if (role) { sql += ' AND om.role = ?'; params.push(role); }
    if (search) { sql += ' AND (m.full_name LIKE ? OR u.username LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    sql += ' ORDER BY o.org_id, m.member_id';
    const [rows] = await pool.execute(sql, params);

    const [orgs] = await pool.query(
      `SELECT DISTINCT o.org_name FROM org_memberships om
        INNER JOIN organizations o ON o.org_id = om.org_id
       WHERE o.org_name IS NOT NULL ORDER BY o.org_name`
    );
    const [roles] = await pool.query(
      `SELECT DISTINCT om.role FROM org_memberships om WHERE om.role <> 'STUDENT' ORDER BY om.role`
    );

    return res.json({
      accounts: rows.map((r) => ({
        userId: r.user_id,
        memberId: r.member_id,
        org: r.org_name || '(general)',
        fullName: r.full_name,
        username: r.username || '(no account)',
        role: r.role,
        isActive: !!r.is_active,
      })),
      filterOrgs: orgs.map((r) => r.org_name),
      filterRoles: roles.map((r) => r.role),
    });
  } catch (err) {
    console.error('[superadmin/accounts]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.put('/accounts/password', async (req, res) => {
  try {
    const username = (req.body.username || '').trim();
    const newPassword = req.body.newPassword || '';
    if (!username || !newPassword) return res.status(400).json({ message: 'Username and new password are required.' });
    if (newPassword.length < 4) return res.status(400).json({ message: 'Password must be at least 4 characters.' });

    const [result] = await pool.execute('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE username = ?', [
      bcrypt.hashSync(newPassword, 10),
      username,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Account not found.' });
    await audit.record(req, audit.ACTIONS.PASSWORD_CHANGE, `password reset for "${username}"`);
    return res.json({ message: `Password reset for "${username}".` });
  } catch (err) {
    console.error('[superadmin/resetPw]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.put('/accounts/:username/status', async (req, res) => {
  try {
    const username = req.params.username;
    const isActive = req.body.isActive ? 1 : 0;
    const [result] = await pool.execute('UPDATE users SET is_active = ? WHERE username = ?', [isActive, username]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Account not found.' });
    await audit.record(req, audit.ACTIONS.USER_STATUS, `account "${username}" ${isActive ? 'activated' : 'deactivated'}`);
    return res.json({ message: `Account "${username}" ${isActive ? 'activated' : 'deactivated'}.` });
  } catch (err) {
    console.error('[superadmin/accountStatus]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- transactions
router.get('/transactions', async (req, res) => {
  try {
    const orgId = num(req.query.orgId);
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const academicId = await resolveAcademicId(year);

    let sql = `
      SELECT s.first_name, s.last_name, fc.fee_name, r.receipt_no, ri.amount_paid,
             rm.full_name AS received_by, r.payment_date, fc.semester, y.school_year
        FROM receipt_items ri
        INNER JOIN payment_receipts r  ON r.receipt_id = ri.receipt_id
        INNER JOIN fee_assessments fa  ON fa.assessment_id = ri.assessment_id
        INNER JOIN fee_catalog fc      ON fc.fee_id = fa.fee_id
        LEFT  JOIN academic_years y    ON y.academic_id = fc.academic_id
        INNER JOIN students s          ON s.student_id = fa.student_id
        LEFT  JOIN members rm          ON rm.member_id = r.received_by_member_id
       WHERE (? = 0 OR r.org_id = ?)`;
    const params = [orgId, orgId];
    if (academicId) { sql += ' AND r.academic_id = ?'; params.push(academicId); }
    if (semester) { sql += ' AND fc.semester = ?'; params.push(semester); }
    sql += ' ORDER BY r.receipt_id DESC';
    const [rows] = await pool.execute(sql, params);

    return res.json({
      total: rows.reduce((sum, r) => sum + Number(r.amount_paid), 0),
      transactions: rows.map((r) => ({
        studentName: `${String(r.first_name).trim()} ${String(r.last_name).trim()}`.trim(),
        feeName: r.fee_name,
        receiptNo: r.receipt_no,
        amountPaid: Number(r.amount_paid),
        receivedBy: r.received_by || '—',
        paymentDate: r.payment_date,
        semester: ay.friendlySemester(r.semester),
        academicYear: r.school_year || '',
      })),
    });
  } catch (err) {
    console.error('[superadmin/transactions]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- expenses (all orgs)
router.get('/expenses', async (req, res) => {
  try {
    const orgId = num(req.query.orgId);
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const academicId = await resolveAcademicId(year);

    let sql = `
      SELECT e.expense_name, e.reference_no, o.org_name, m.full_name AS recorded_by,
             e.amount, e.expense_date, e.semester, y.school_year
        FROM expenses e
        INNER JOIN organizations o ON o.org_id = e.org_id
        INNER JOIN members m       ON m.member_id = e.recorded_by_member_id
        LEFT  JOIN academic_years y ON y.academic_id = e.academic_id
       WHERE (? = 0 OR e.org_id = ?)`;
    const params = [orgId, orgId];
    if (academicId) { sql += ' AND e.academic_id = ?'; params.push(academicId); }
    if (semester) { sql += ' AND e.semester = ?'; params.push(semester); }
    sql += ' ORDER BY e.expense_id DESC';
    const [rows] = await pool.execute(sql, params);

    return res.json({
      total: rows.reduce((sum, r) => sum + Number(r.amount), 0),
      expenses: rows.map((r) => ({
        expenseName: r.expense_name,
        referenceNo: r.reference_no,
        orgName: r.org_name,
        recordedBy: r.recorded_by,
        amount: Number(r.amount),
        expenseDate: r.expense_date,
        semester: ay.friendlySemester(r.semester),
        academicYear: r.school_year || '',
      })),
    });
  } catch (err) {
    console.error('[superadmin/expenses]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- departments
router.get('/departments', async (req, res) => {
  const [rows] = await pool.query('SELECT dep_id, dep_name, dep_code FROM departments ORDER BY dep_id');
  return res.json({ departments: rows });
});

router.post('/departments', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    const code = (req.body.code || '').trim();
    if (!name || !code) return res.status(400).json({ message: 'Department name and code are required.' });

    const [dup] = await pool.execute(
      'SELECT dep_id FROM departments WHERE LOWER(dep_name) = LOWER(?) OR LOWER(dep_code) = LOWER(?)',
      [name, code]
    );
    if (dup.length > 0) {
      return res.status(409).json({ message: `A department with this name or code already exists (ID ${dup[0].dep_id}).` });
    }

    const [result] = await pool.execute('INSERT INTO departments (dep_name, dep_code) VALUES (?,?)', [name, code]);
    return res.json({ message: `Department "${name}" added (ID ${result.insertId}).`, depId: result.insertId });
  } catch (err) {
    console.error('[superadmin/addDepartment]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// -------------------------------------------------------------- organizations
router.get('/organizations', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT o.org_id, o.org_name, o.org_code, o.description, o.dep_id, o.is_active, d.dep_name
       FROM organizations o LEFT JOIN departments d ON d.dep_id = o.dep_id
      ORDER BY o.org_id`
  );
  return res.json({ organizations: rows });
});

router.post('/organizations', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    const code = (req.body.code || '').trim();
    const description = (req.body.description || '').trim();
    const depId = req.body.depId ? num(req.body.depId) : null;
    if (!name || !code) return res.status(400).json({ message: 'Organization name and code are required.' });

    const [result] = await pool.execute(
      'INSERT INTO organizations (org_name, org_code, description, dep_id) VALUES (?,?,?,?)',
      [name, code, description, depId]
    );
    await audit.record(req, audit.ACTIONS.ADD_ORGANIZATION, `${name} (${code}) id=${result.insertId}`);
    return res.json({ message: `Organization "${name}" added (ID ${result.insertId}).`, orgId: result.insertId });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'An organization with this code already exists.' });
    }
    console.error('[superadmin/addOrganization]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- students
const DEFAULT_STUDENT_PASSWORD = 'password';

async function nextSchoolId() {
  const [[row]] = await pool.query(
    'SELECT COALESCE(MAX(CAST(school_id AS UNSIGNED)), 0) AS maxId FROM students'
  );
  return String(row.maxId + 1);
}

router.post('/students', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const firstName = (req.body.firstName || '').trim();
    const lastName = (req.body.lastName || '').trim();
    const section = (req.body.section || '').trim() || null;
    const email = (req.body.email || '').trim() || null;
    const depId = num(req.body.departmentId);

    if (!firstName || !lastName) { conn.release(); return res.status(400).json({ message: 'First name and last name are required.' }); }
    if (!depId) { conn.release(); return res.status(400).json({ message: 'Select a department for the student.' }); }

    // Enrollment year = current school year (fees for it are auto-charged below).
    const academicId = await ay.ensureAcademicId(ay.currentSchoolYearLabel());

    await conn.beginTransaction();

    const schoolId = await nextSchoolId();
    const [userDup] = await conn.execute('SELECT 1 FROM users WHERE username = ?', [schoolId]);
    if (userDup.length > 0) {
      await conn.rollback();
      conn.release();
      return res.status(409).json({ message: `School ID ${schoolId} is already used as a username.` });
    }

    const [studentRes] = await conn.execute(
      'INSERT INTO students (school_id, first_name, last_name, dep_id, academic_id, section) VALUES (?,?,?,?,?,?)',
      [schoolId, firstName, lastName, depId, academicId, section]
    );
    const studentId = studentRes.insertId;

    const [memberRes] = await conn.execute(
      'INSERT INTO members (full_name, email, student_id) VALUES (?,?,?)',
      [`${firstName} ${lastName}`, email, studentId]
    );

    await conn.execute(
      "INSERT INTO users (username, password_hash, member_id, is_active, must_change_password) VALUES (?,?,?,1,1)",
      [schoolId, bcrypt.hashSync(DEFAULT_STUDENT_PASSWORD, 10), memberRes.insertId]
    );

    // Students hold a STUDENT membership with no organization (org_id NULL).
    await conn.execute("INSERT INTO org_memberships (member_id, org_id, role) VALUES (?,NULL,'STUDENT')", [
      memberRes.insertId,
    ]);

    // Auto-charge: copy every fee template of the enrollment year that applies
    // to this student (school-wide orgs charge everyone, department orgs only
    // charge that department's students). Replaces the old DB trigger.
    const [feeRows] = await conn.execute(
      `SELECT fc.fee_id, fc.amount
         FROM fee_catalog fc
         INNER JOIN organizations o ON o.org_id = fc.org_id
        WHERE fc.academic_id = ?
          AND (o.dep_id IS NULL OR o.dep_id = ?)`,
      [academicId, depId]
    );
    let feesAssigned = 0;
    for (const fee of feeRows) {
      await conn.execute(
        'INSERT INTO fee_assessments (fee_id, student_id, amount, amount_paid) VALUES (?,?,?,0)',
        [fee.fee_id, studentId, fee.amount]
      );
      feesAssigned += 1;
    }

    await conn.commit();
    conn.release();

    await audit.record(req, audit.ACTIONS.ADD_STUDENT, `school ID ${schoolId} | fees auto-assigned: ${feesAssigned}`);
    return res.json({
      message:
        `Student added.\nSchool ID: ${schoolId}\nUsername: ${schoolId}\n` +
        `Default password: ${DEFAULT_STUDENT_PASSWORD} (change required on first login).\n` +
        `Fees auto-assigned for ${ay.currentSchoolYearLabel()}: ${feesAssigned}` +
        (feesAssigned === 0 ? ' (no fee templates exist for this school year yet)' : ''),
      schoolId,
      feesAssigned,
    });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    conn.release();
    console.error('[superadmin/addStudent]', err);
    return res.status(500).json({ message: 'Could not add the student: ' + err.message });
  }
});

// -------------------------------------------------------------- member accounts
router.post('/members', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const name = (req.body.name || '').trim();
    const schoolId = (req.body.schoolId || '').trim();
    const orgId = num(req.body.orgId);
    const role = (req.body.role || '').trim();
    const username = (req.body.username || '').trim();
    const password = req.body.password || '';

    if (!name) { conn.release(); return res.status(400).json({ message: 'Member name is required.' }); }
    if (!username) { conn.release(); return res.status(400).json({ message: 'Username is required.' }); }
    if (!password) { conn.release(); return res.status(400).json({ message: 'Password is required.' }); }
    if (!role) { conn.release(); return res.status(400).json({ message: 'Select a role for the member.' }); }
    if (role.toUpperCase() === 'STUDENT') {
      conn.release();
      return res.status(400).json({ message: 'Students are not organization members. Create student accounts with Add Student instead.' });
    }
    if (!orgId) { conn.release(); return res.status(400).json({ message: 'Select an organization for the member.' }); }

    const [[org]] = await pool.execute('SELECT is_active FROM organizations WHERE org_id = ?', [orgId]);
    if (!org) { conn.release(); return res.status(404).json({ message: 'Organization not found.' }); }
    if (!org.is_active) { conn.release(); return res.status(400).json({ message: 'That organization is deactivated. Reactivate it first.' }); }

    const [dup] = await pool.execute('SELECT 1 FROM users WHERE username = ?', [username]);
    if (dup.length > 0) { conn.release(); return res.status(409).json({ message: `Username "${username}" is already taken.` }); }

    // Optional link to an existing student record (by school ID).
    let studentId = null;
    if (schoolId) {
      const [found] = await pool.execute('SELECT student_id FROM students WHERE school_id = ?', [schoolId]);
      if (found.length > 0) studentId = found[0].student_id;
    }

    await conn.beginTransaction();
    const [memberRes] = await conn.execute('INSERT INTO members (full_name, student_id) VALUES (?,?)', [name, studentId]);
    await conn.execute('INSERT INTO org_memberships (member_id, org_id, role) VALUES (?,?,?)', [memberRes.insertId, orgId, role.toUpperCase()]);
    await conn.execute("INSERT INTO users (username, password_hash, member_id, is_active) VALUES (?,?,?,1)", [
      username,
      bcrypt.hashSync(password, 10),
      memberRes.insertId,
    ]);
    await conn.commit();
    conn.release();

    await audit.record(req, audit.ACTIONS.ADD_MEMBER, `${username} as ${role.toUpperCase()} in org #${orgId}`);
    return res.json({ message: `Account "${username}" created for ${name}.` });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    conn.release();
    console.error('[superadmin/addMember]', err);
    return res.status(500).json({ message: 'Could not create account: ' + err.message });
  }
});

module.exports = router;
