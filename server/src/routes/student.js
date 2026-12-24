// Student self-service routes (role STUDENT, scoped to their own student_id).
// Mirrors the jStudents frame of the desktop app — read-only money data:
//   GET /dashboard               balance cards
//   GET /fees?status=all|unpaid|paid
//   GET /receipts                receipt lines
//   GET /receipts/:receiptNo     receipt detail (header + items)
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth, requireRole('STUDENT'));

router.use(async (req, res, next) => {
  if (!req.auth.studentId) {
    return res.status(400).json({
      message:
        'This account is not linked to a student record. Ask the administrator to add the school ID to your member profile.',
    });
  }
  return next();
});

// ---------------------------------------------------------------- dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const studentId = req.auth.studentId;
    const [[assessed]] = await pool.execute('SELECT COALESCE(SUM(amount),0) AS total FROM fee_assessments WHERE student_id = ?', [studentId]);
    const [[paid]] = await pool.execute('SELECT COALESCE(SUM(amount_paid),0) AS total FROM fee_assessments WHERE student_id = ?', [studentId]);
    const [[open]] = await pool.execute('SELECT COUNT(*) AS n FROM fee_assessments WHERE student_id = ? AND amount_paid < amount', [studentId]);

    const [[student]] = await pool.execute(
      `SELECT s.school_id, s.first_name, s.last_name, s.section,
              d.dep_name, m.email, m.full_name
         FROM students s
         INNER JOIN members m     ON m.student_id = s.student_id
         LEFT  JOIN departments d ON d.dep_id = s.dep_id
        WHERE s.student_id = ?`,
      [studentId]
    );

    return res.json({
      totalAssessed: assessed.total || 0,
      totalPaid: paid.total || 0,
      outstanding: (assessed.total || 0) - (paid.total || 0),
      openFees: open.n,
      student: student
        ? {
            name: student.full_name || `${student.first_name} ${student.last_name}`,
            schoolId: student.school_id,
            section: student.section || '—',
            department: student.dep_name || '—',
            email: student.email || '—',
          }
        : null,
    });
  } catch (err) {
    console.error('[student/dashboard]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- fees
router.get('/fees', async (req, res) => {
  try {
    const studentId = req.auth.studentId;
    const status = (req.query.status || 'all').trim();

    let where = 'WHERE fa.student_id = ?';
    if (status === 'unpaid') where += ' AND fa.amount_paid < fa.amount';
    if (status === 'paid') where += ' AND fa.amount_paid >= fa.amount';

    const [rows] = await pool.execute(
      `SELECT fa.assessment_id, fc.fee_name, o.org_name, COALESCE(y.school_year, '') AS academic_year,
              fc.semester, fa.amount, fa.amount_paid
         FROM fee_assessments fa
         INNER JOIN fee_catalog fc   ON fc.fee_id = fa.fee_id
         INNER JOIN organizations o  ON o.org_id = fc.org_id
         LEFT  JOIN academic_years y ON y.academic_id = fc.academic_id
         ${where}
        ORDER BY academic_year DESC, o.org_name, fa.assessment_id`,
      [studentId]
    );

    return res.json({
      fees: rows.map((r) => ({
        assessmentId: r.assessment_id,
        feeName: r.fee_name,
        orgName: r.org_name,
        academicYear: r.academic_year,
        semester: ay.friendlySemester(r.semester),
        amount: Number(r.amount),
        amountPaid: Number(r.amount_paid),
        balance: Number(r.amount) - Number(r.amount_paid),
        status: Number(r.amount_paid) >= Number(r.amount) ? 'paid' : 'unpaid',
      })),
    });
  } catch (err) {
    console.error('[student/fees]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- receipts
router.get('/receipts', async (req, res) => {
  try {
    const studentId = req.auth.studentId;
    const [rows] = await pool.execute(
      `SELECT r.receipt_no, fc.fee_name, r.payment_date, ri.amount_paid
         FROM payment_receipts r
         INNER JOIN receipt_items ri   ON ri.receipt_id = r.receipt_id
         INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
         INNER JOIN fee_catalog fc     ON fc.fee_id = fa.fee_id
        WHERE r.student_id = ?
        ORDER BY r.receipt_id DESC, ri.item_id`,
      [studentId]
    );
    return res.json({
      receipts: rows.map((r) => ({
        receiptNo: r.receipt_no,
        feeName: r.fee_name,
        paymentDate: r.payment_date,
        amountPaid: Number(r.amount_paid),
      })),
    });
  } catch (err) {
    console.error('[student/receipts]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

router.get('/receipts/:receiptNo', async (req, res) => {
  try {
    const studentId = req.auth.studentId;
    const receiptNo = req.params.receiptNo;

    const [[header]] = await pool.execute(
      `SELECT r.receipt_no, r.payment_date, r.total_amount,
              CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS student_name,
              s.school_id, o.org_name, o.org_code, rm.full_name AS received_by
         FROM payment_receipts r
         INNER JOIN students s      ON s.student_id = r.student_id
         INNER JOIN organizations o ON o.org_id = r.org_id
         LEFT  JOIN members rm      ON rm.member_id = r.received_by_member_id
        WHERE r.receipt_no = ? AND r.student_id = ?`,
      [receiptNo, studentId]
    );
    if (!header) return res.status(404).json({ message: 'Receipt not found.' });

    const [items] = await pool.execute(
      `SELECT fc.fee_name, ri.amount_paid, COALESCE(y.school_year, '') AS academic_year,
              fc.semester, (fa.amount_paid >= fa.amount) AS settled
         FROM receipt_items ri
         INNER JOIN payment_receipts r ON r.receipt_id = ri.receipt_id
         INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
         INNER JOIN fee_catalog fc     ON fc.fee_id = fa.fee_id
         LEFT  JOIN academic_years y   ON y.academic_id = fc.academic_id
        WHERE r.receipt_no = ? AND r.student_id = ?
        ORDER BY ri.item_id`,
      [receiptNo, studentId]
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
    console.error('[student/receiptDetail]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
