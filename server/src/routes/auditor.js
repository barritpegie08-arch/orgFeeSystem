// Auditor (organization-scoped) routes.
// Mirrors the jAuditor frame of the desktop app:
//   GET  /dashboard   collected vs expense vs balance + expense list (filters)
//   POST /expenses    record an expense (auto reference number)
//   GET  /report      printable report (totals + mixed rows, month/day filters)
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const audit = require('../utils/audit');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth, requireRole('AUDITOR'));

const PESO = (n) => `₱${Number(n || 0).toFixed(2)}`;

async function collectedTotal(orgId, academicId, semester, month, day) {
  let sql = 'SELECT COALESCE(SUM(total_amount),0) AS total FROM payment_receipts r WHERE org_id = ?';
  const params = [orgId];
  if (academicId) { sql += ' AND r.academic_id = ?'; params.push(academicId); }
  if (month) { sql += " AND DATE_FORMAT(r.payment_date,'%Y-%m') = ?"; params.push(month); }
  if (semester) {
    sql += ` AND r.receipt_id IN (
               SELECT ri.receipt_id FROM receipt_items ri
               INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
               INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
              WHERE fc.semester = ?)`;
    params.push(semester);
  }
  if (day) { sql += ' AND DATE(r.payment_date) = ?'; params.push(day); }
  const [[row]] = await pool.execute(sql, params);
  return row.total || 0;
}

async function expenseTotal(orgId, academicId, semester, month, day) {
  let sql = 'SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE org_id = ?';
  const params = [orgId];
  if (academicId) { sql += ' AND academic_id = ?'; params.push(academicId); }
  if (month) { sql += " AND DATE_FORMAT(expense_date,'%Y-%m') = ?"; params.push(month); }
  if (semester) { sql += ' AND semester = ?'; params.push(semester); }
  if (day) { sql += ' AND DATE(expense_date) = ?'; params.push(day); }
  const [[row]] = await pool.execute(sql, params);
  return row.total || 0;
}

// ---------------------------------------------------------------- dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const academicId = await ay.findAcademicId(year);

    const collected = await collectedTotal(orgId, academicId, semester, '', '');
    const spent = await expenseTotal(orgId, academicId, semester, '', '');

    let sql = `
      SELECT e.expense_name, e.reference_no, e.amount, e.expense_date, e.semester,
             COALESCE(y.school_year, '') AS academic_year,
             m.full_name AS recorded_by, o.org_name
        FROM expenses e
        INNER JOIN organizations o  ON o.org_id = e.org_id
        INNER JOIN members m        ON m.member_id = e.recorded_by_member_id
        LEFT  JOIN academic_years y ON y.academic_id = e.academic_id
       WHERE e.org_id = ?`;
    const params = [orgId];
    if (academicId) { sql += ' AND e.academic_id = ?'; params.push(academicId); }
    if (semester) { sql += ' AND e.semester = ?'; params.push(semester); }
    sql += ' ORDER BY e.expense_id DESC';
    const [rows] = await pool.execute(sql, params);

    return res.json({
      collectedTotal: collected,
      expenseTotal: spent,
      balance: collected - spent,
      expenses: rows.map((r) => ({
        expenseName: r.expense_name,
        referenceNo: r.reference_no,
        orgName: r.org_name,
        recordedBy: r.recorded_by,
        amount: Number(r.amount),
        expenseDate: r.expense_date,
        semester: ay.friendlySemester(r.semester),
        academicYear: r.academic_year,
      })),
    });
  } catch (err) {
    console.error('[auditor/dashboard]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// ---------------------------------------------------------------- record expense
router.post('/expenses', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    const amount = Number(req.body.amount);
    const semester = ay.toSemesterValue(req.body.semester || '1st');
    const year = (req.body.academicYear || '').trim();

    if (!name) return res.status(400).json({ message: 'Expense name is required.' });
    if (!year) return res.status(400).json({ message: 'School Year is required (e.g. 2026-2027).' });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Amount must be a number greater than zero.' });

    // Random suffix keeps reference_no UNIQUE for same-millisecond entries.
    const reference = `EXP-${Date.now() % 100000000}-${100 + Math.floor(Math.random() * 900)}`;
    const academicId = await ay.ensureAcademicId(year);

    await pool.execute(
      'INSERT INTO expenses (expense_name, reference_no, amount, org_id, recorded_by_member_id, expense_date, semester, academic_id) VALUES (?,?,?,?,?,NOW(),?,?)',
      [name, reference, amount, req.auth.orgId, req.auth.memberId, semester, academicId]
    );

    await audit.record(req, audit.ACTIONS.RECORD_EXPENSE, `${reference} | ${name} | ${amount.toFixed(2)} | ${year} ${ay.friendlySemester(semester)}`);
    return res.json({ message: `Expense recorded.\nReference No.: ${reference}\nAmount: ${PESO(amount)}`, referenceNo: reference });
  } catch (err) {
    console.error('[auditor/recordExpense]', err);
    return res.status(500).json({ message: 'Could not save expense: ' + err.message });
  }
});

// ---------------------------------------------------------------- report
router.get('/report', async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const year = (req.query.year || '').trim();
    const semester = ay.toSemesterValue(req.query.semester || '');
    const month = (req.query.month || '').trim();
    const day = (req.query.day || '').trim();
    const academicId = await ay.findAcademicId(year);

    const collected = await collectedTotal(orgId, academicId, semester, month, day);
    const spent = await expenseTotal(orgId, academicId, semester, month, day);

    // Income rows (grouped receipts)
    let paySql = `
      SELECT r.receipt_no, CONCAT(TRIM(s.first_name), ' ', TRIM(s.last_name)) AS name,
             r.total_amount, r.payment_date, COALESCE(y.school_year, '') AS academic_year
        FROM payment_receipts r
        INNER JOIN students s ON s.student_id = r.student_id
        LEFT  JOIN academic_years y ON y.academic_id = r.academic_id
       WHERE r.org_id = ?`;
    const payParams = [orgId];
    if (academicId) { paySql += ' AND r.academic_id = ?'; payParams.push(academicId); }
    if (month) { paySql += " AND DATE_FORMAT(r.payment_date,'%Y-%m') = ?"; payParams.push(month); }
    if (semester) {
      paySql += ` AND r.receipt_id IN (
                    SELECT ri.receipt_id FROM receipt_items ri
                    INNER JOIN fee_assessments fa ON fa.assessment_id = ri.assessment_id
                    INNER JOIN fee_catalog fc ON fc.fee_id = fa.fee_id
                   WHERE fc.semester = ?)`;
      payParams.push(semester);
    }
    if (day) { paySql += ' AND DATE(r.payment_date) = ?'; payParams.push(day); }
    paySql += ' ORDER BY r.receipt_id DESC';
    const [payRows] = await pool.execute(paySql, payParams);

    // Outgo rows (expenses)
    let expSql = `
      SELECT e.expense_name, e.reference_no, e.amount, e.expense_date,
             COALESCE(y.school_year, '') AS academic_year
        FROM expenses e
        LEFT JOIN academic_years y ON y.academic_id = e.academic_id
       WHERE e.org_id = ?`;
    const expParams = [orgId];
    if (academicId) { expSql += ' AND e.academic_id = ?'; expParams.push(academicId); }
    if (month) { expSql += " AND DATE_FORMAT(e.expense_date,'%Y-%m') = ?"; expParams.push(month); }
    if (semester) { expSql += ' AND e.semester = ?'; expParams.push(semester); }
    if (day) { expSql += ' AND DATE(e.expense_date) = ?'; expParams.push(day); }
    expSql += ' ORDER BY e.expense_id DESC';
    const [expRows] = await pool.execute(expSql, expParams);

    const rows = [
      ...payRows.map((r) => ({
        date: r.payment_date,
        type: 'PAYMENT',
        reference: r.receipt_no,
        detail: r.name,
        amount: Number(r.total_amount),
        academicYear: r.academic_year,
      })),
      ...expRows.map((r) => ({
        date: r.expense_date,
        type: 'EXPENSE',
        reference: r.reference_no,
        detail: r.expense_name,
        amount: -Number(r.amount),
        academicYear: r.academic_year,
      })),
    ].sort((a, b) => (a.date < b.date ? 1 : -1));

    return res.json({
      collectedTotal: collected,
      expenseTotal: spent,
      net: collected - spent,
      rows,
      paymentLines: payRows.map((r) => ({
        date: r.payment_date,
        receiptNo: r.receipt_no,
        payer: r.name,
        receivedBy: '—',
        amount: Number(r.total_amount),
      })),
      expenseLines: expRows.map((r) => ({
        date: r.expense_date,
        referenceNo: r.reference_no,
        expenseName: r.expense_name,
        amount: Number(r.amount),
      })),
    });
  } catch (err) {
    console.error('[auditor/report]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
