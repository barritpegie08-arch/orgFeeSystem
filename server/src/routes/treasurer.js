// Treasurer (organization-scoped) routes.
// Mirrors the JTreasurer frame of the desktop app:
//   GET  /dashboard                 cards + recent payments
//   GET  /students/:schoolId/fees   search a student's fees for recording payment
//   POST /payments                  record a multi-fee payment (one receipt)
//   GET  /receipts                  receipts list (search + year filter)
//   GET  /receipts/:receiptNo       receipt header + fee lines (for printing)
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const audit = require('../utils/audit');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth, requireRole('TREASURER'));

function num(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

// ---------------------------------------------------------------- dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const orgId = req.auth.orgId;

    const [[today]] = await pool.execute(
      'SELECT COALESCE(SUM(total_amount),0) AS total, COUNT(*) AS receipts, COUNT(DISTINCT student_id) AS students FROM payment_receipts WHERE org_id = ? AND DATE(payment_date) = CURDATE()',
      [orgId]
    );
    const [[overall]] = await pool.execute(
      'SELECT COALESCE(SUM(total_amount),0) AS total, COUNT(*) AS receipts FROM payment_receipts WHERE org_id = ?',
      [orgId]
    );
    const [[paid]] = await pool.execute(
      'SELECT COUNT(DISTINCT student_id) AS n FROM payment_receipts WHERE org_id = ?',
      [orgId]
    );
    const [[enrolled]] = await pool.execute(
      `SELECT COUNT(DISTINCT fa.student_id) AS n
         FROM fee_assessments fa
         INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
        WHERE fc.org_id = ?`,
      [orgId]
    );
    const [[outstanding]] = await pool.execute(
      `SELECT COUNT(*) AS n
         FROM fee_assessments fa
         INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
        WHERE fc.org_id = ? AND fa.amount_paid < fa.amount`,
      [orgId]
    );

    const [recent] = await pool.execute(
      `SELECT r.receipt_no, r.total_amount, r.payment_date, rm.full_name AS received_by,
              CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS student_name
         FROM payment_receipts r
         INNER JOIN students s ON s.student_id = r.student_id
         LEFT  JOIN members rm ON rm.member_id = r.received_by_member_id
        WHERE r.org_id = ?
        ORDER BY r.receipt_id DESC
        LIMIT 5`,
      [orgId]
    );

    return res.json({
      collectedToday: today.total || 0,
      receiptsToday: today.receipts || 0,
      studentsToday: today.students || 0,
      totalCollected: overall.total || 0,
      receiptsTotal: overall.receipts || 0,
      paidStudents: paid.n,
      enrolledStudents: enrolled.n,
      outstanding: outstanding.n,
      recentPayments: recent.map((r) => ({
        receiptNo: r.receipt_no,
        studentName: r.student_name,
        totalAmount: Number(r.total_amount),
        receivedBy: r.received_by || '—',
        paymentDate: r.payment_date,
      })),
    });
  } catch (err) {
    console.error('[treasurer/dashboard]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ------------------------------------------------- search a student's fees
router.get('/students/:schoolId/fees', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const schoolId = (req.params.schoolId || '').trim();
    const feeName = (req.query.feeName || '').trim();
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const academicId = await ay.findAcademicId(year);

    if (!schoolId) return res.status(400).json({ message: 'Enter a school ID to search.' });

    const [student] = await pool.execute(
      `SELECT s.student_id, s.school_id, s.first_name, s.last_name, d.dep_name
         FROM students s LEFT JOIN departments d ON d.dep_id = s.dep_id
        WHERE s.school_id = ?`,
      [schoolId]
    );
    if (student.length === 0) return res.status(404).json({ message: 'No student found with that school ID.' });

    let sql = `
      SELECT fa.assessment_id, fc.fee_name, fc.amount AS catalog_amount, fa.amount, fa.amount_paid,
             COALESCE(y.school_year, '') AS academic_year, fc.semester
        FROM fee_assessments fa
        INNER JOIN fee_catalog fc   ON fc.fee_id = fa.fee_id
        LEFT  JOIN academic_years y ON y.academic_id = fc.academic_id
       WHERE fc.org_id = ? AND fa.student_id = ?`;
    const params = [orgId, student[0].student_id];
    if (feeName) { sql += ' AND fc.fee_name = ?'; params.push(feeName); }
    if (academicId) { sql += ' AND fc.academic_id = ?'; params.push(academicId); }
    if (semester) { sql += ' AND fc.semester = ?'; params.push(semester); }
    sql += " ORDER BY (fa.amount_paid >= fa.amount) ASC, academic_year DESC";
    const [rows] = await pool.execute(sql, params);

    return res.json({
      student: {
        studentId: student[0].student_id,
        schoolId: student[0].school_id,
        name: `${String(student[0].first_name).trim()} ${String(student[0].last_name).trim()}`.trim(),
        department: student[0].dep_name || '',
      },
      fees: rows.map((r) => ({
        assessmentId: r.assessment_id,
        feeName: r.fee_name,
        amount: Number(r.amount),
        amountPaid: Number(r.amount_paid),
        balance: Number(r.amount) - Number(r.amount_paid),
        academicYear: r.academic_year,
        semester: ay.friendlySemester(r.semester),
        status: Number(r.amount_paid) >= Number(r.amount) ? 'paid' : 'unpaid',
      })),
    });
  } catch (err) {
    console.error('[treasurer/searchFees]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ------------------------------------------------- record a multi-fee payment
router.post('/payments', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const studentId = num(req.body.studentId);
    const assessmentIds = Array.isArray(req.body.assessmentIds) ? req.body.assessmentIds.map(num).filter(Boolean) : [];
    const amountTendered = Number(req.body.amountTendered);

    if (assessmentIds.length === 0) { conn.release(); return res.status(400).json({ message: 'No fee selected to pay.' }); }

    await conn.beginTransaction();

    // Step 1: validate every selected fee and sum the balances (row-locked).
    let total = 0;
    let academicId = null;
    const balances = [];
    for (const assessmentId of assessmentIds) {
      const [rows] = await conn.execute(
        `SELECT fa.assessment_id, fa.amount, fa.amount_paid, fc.academic_id
           FROM fee_assessments fa
           INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
          WHERE fa.assessment_id = ? AND fa.student_id = ? AND fc.org_id = ?
          FOR UPDATE`,
        [assessmentId, studentId, req.auth.orgId]
      );
      if (rows.length === 0) throw new Error(`Fee #${assessmentId} was not found.`);
      const fee = rows[0];
      const balance = Number(fee.amount) - Number(fee.amount_paid);
      if (balance <= 0) throw new Error('One of the selected fees is already fully paid.');
      if (academicId === null) academicId = fee.academic_id;
      else if (fee.academic_id !== academicId) {
        throw new Error('The selected fees belong to different school years. Settle one school year at a time.');
      }
      balances.push({ assessmentId, balance });
      total += balance;
    }

    // Exact payment only (same rule as the desktop app).
    if (Math.abs(amountTendered - total) > 0.005) {
      throw new Error(
        amountTendered < total
          ? `Insufficient payment: total due is ₱${total.toFixed(2)}.`
          : `Overpayment not allowed: total due is ₱${total.toFixed(2)}.`
      );
    }

    // Step 2: one receipt header row.
    const receiptNo = `${req.auth.orgCode}-${Date.now() % 1000000}-${100 + Math.floor(Math.random() * 900)}`;
    const [receiptRes] = await conn.execute(
      'INSERT INTO payment_receipts (receipt_no, student_id, org_id, total_amount, received_by_member_id, academic_id) VALUES (?,?,?,?,?,?)',
      [receiptNo, studentId, req.auth.orgId, total, req.auth.memberId, academicId]
    );
    const receiptId = receiptRes.insertId;

    // Step 3: update each assessment + write its receipt line.
    for (const { assessmentId, balance } of balances) {
      await conn.execute('UPDATE fee_assessments SET amount_paid = amount_paid + ? WHERE assessment_id = ?', [
        balance,
        assessmentId,
      ]);
      await conn.execute('INSERT INTO receipt_items (receipt_id, assessment_id, amount_paid) VALUES (?,?,?)', [
        receiptId,
        assessmentId,
        balance,
      ]);
    }

    await conn.commit();
    conn.release();

    await audit.record(req, audit.ACTIONS.RECORD_PAYMENT, `receipt ${receiptNo} | total ${total.toFixed(2)} | ${assessmentIds.length} fee(s) settled`);
    return res.json({ message: 'Payment recorded successfully!', receiptNo, total });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    conn.release();
    console.error('[treasurer/payments]', err);
    return res.status(400).json({ message: 'Payment failed: ' + err.message });
  }
});

// ---------------------------------------------------------------- receipts
router.get('/receipts', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const search = (req.query.search || '').trim();
    const year = (req.query.year || '').trim();
    const academicId = await ay.findAcademicId(year);

    let sql = `
      SELECT r.receipt_id, r.receipt_no, r.total_amount, r.payment_date,
             rm.full_name AS received_by,
             CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS student_name
        FROM payment_receipts r
        INNER JOIN students s ON s.student_id = r.student_id
        LEFT  JOIN members rm ON rm.member_id = r.received_by_member_id
       WHERE r.org_id = ?`;
    const params = [orgId];
    if (search) { sql += ' AND CONCAT(TRIM(s.first_name), \' \', TRIM(s.last_name)) LIKE ?'; params.push(`%${search}%`); }
    if (academicId) { sql += ' AND r.academic_id = ?'; params.push(academicId); }
    sql += ' ORDER BY r.receipt_id DESC';
    const [rows] = await pool.execute(sql, params);

    return res.json({
      receipts: rows.map((r) => ({
        receiptNo: r.receipt_no,
        studentName: r.student_name,
        totalAmount: Number(r.total_amount),
        receivedBy: r.received_by || '—',
        paymentDate: r.payment_date,
      })),
    });
  } catch (err) {
    console.error('[treasurer/receipts]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.get('/receipts/:receiptNo', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const receiptNo = req.params.receiptNo;

    const [[header]] = await pool.execute(
      `SELECT r.receipt_no, r.payment_date, r.total_amount,
              CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS student_name,
              s.school_id, o.org_name, o.org_code, rm.full_name AS received_by
         FROM payment_receipts r
         INNER JOIN students s      ON s.student_id = r.student_id
         INNER JOIN organizations o ON o.org_id = r.org_id
         LEFT  JOIN members rm      ON rm.member_id = r.received_by_member_id
        WHERE r.org_id = ? AND r.receipt_no = ?`,
      [orgId, receiptNo]
    );
    if (!header) return res.status(404).json({ message: 'Receipt not found in this organization.' });

    const [items] = await pool.execute(
      `SELECT fc.fee_name, ri.amount_paid, COALESCE(y.school_year, '') AS academic_year,
              fc.semester, (fa.amount_paid >= fa.amount) AS settled
         FROM receipt_items ri
         INNER JOIN payment_receipts r ON r.receipt_id = ri.receipt_id
         INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
         INNER JOIN fee_catalog fc     ON fc.fee_id = fa.fee_id
         LEFT  JOIN academic_years y   ON y.academic_id = fc.academic_id
        WHERE r.org_id = ? AND r.receipt_no = ?
        ORDER BY ri.item_id`,
      [orgId, receiptNo]
    );

    return res.json({
      receipt: {
        receiptNo: header.receipt_no,
        paymentDate: header.payment_date,
        studentName: header.student_name,
        schoolId: header.school_id,
        totalAmount: Number(header.total_amount),
        receivedBy: header.received_by || '—',
        orgName: header.org_name,
        orgCode: header.org_code,
      },
      items: items.map((r) => ({
        feeName: r.fee_name,
        amountPaid: Number(r.amount_paid),
        academicYear: r.academic_year,
        semester: ay.friendlySemester(r.semester),
        status: r.settled ? 'paid' : 'unpaid',
      })),
    });
  } catch (err) {
    console.error('[treasurer/receiptDetail]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
