// GET /api/meta/options — shared dropdown data for all roles:
// academic years, current school year/semester, and (for the Super Admin)
// the department + organization lists used by the creation dialogs.
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const ay = require('../utils/academicYear');

const router = express.Router();
router.use(requireAuth);

router.get('/options', async (req, res) => {
  try {
    const years = await ay.listYearLabels();
    const options = {
      academicYears: years,
      currentYear: ay.currentSchoolYearLabel(),
      currentSemester: ay.friendlySemester(ay.currentSemesterValue()),
    };

    if (req.auth.role === 'SUPERADMIN') {
      const [departments] = await pool.query(
        'SELECT dep_id, dep_name, dep_code FROM departments ORDER BY dep_id'
      );
      const [organizations] = await pool.query(
        `SELECT o.org_id, o.org_name, o.org_code, o.description, o.dep_id, o.is_active,
                d.dep_name
           FROM organizations o
           LEFT JOIN departments d ON d.dep_id = o.dep_id
          ORDER BY o.org_id`
      );
      options.departments = departments;
      options.organizations = organizations;
    }

    // Fee-name dropdown for the treasurer's payment search (org-scoped).
    if (req.auth.role === 'TREASURER' && req.auth.orgId) {
      const [feeNames] = await pool.execute(
        'SELECT DISTINCT fee_name FROM fee_catalog WHERE org_id = ? ORDER BY fee_name',
        [req.auth.orgId]
      );
      options.feeNames = feeNames.map((r) => r.fee_name);
    }

    return res.json(options);
  } catch (err) {
    console.error('[meta/options]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

// Distinct months (yyyy-MM) and days (yyyy-MM-dd) present in this org's
// receipts and expenses — used by the Auditor report filters.
router.get('/periods', requireRole('AUDITOR'), async (req, res) => {
  try {
    const orgId = req.auth.orgId;
    const [months] = await pool.execute(
      `SELECT ym FROM (
         SELECT DATE_FORMAT(payment_date, '%Y-%m') AS ym FROM payment_receipts WHERE org_id = ?
         UNION
         SELECT DATE_FORMAT(expense_date, '%Y-%m') AS ym FROM expenses WHERE org_id = ?
       ) t WHERE ym IS NOT NULL AND ym <> '' ORDER BY ym DESC`,
      [orgId, orgId]
    );
    return res.json({ months: months.map((r) => r.ym) });
  } catch (err) {
    console.error('[meta/periods]', err);
    return res.status(500).json({ message: 'DB error: ' + err.message });
  }
});

module.exports = router;
