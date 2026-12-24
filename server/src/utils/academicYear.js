// Academic-year + semester helpers (same rules as the desktop app):
//   school year runs August 1 -> June 30 of the next year;
//   August to December = 1st semester, January to July = 2nd semester.
const pool = require('../db');

function currentSchoolYearLabel(now = new Date()) {
  const year = now.getFullYear();
  return now.getMonth() + 1 >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function currentSemesterValue(now = new Date()) {
  return now.getMonth() + 1 >= 8 ? '1st' : '2nd';
}

/** '1st Semester' / '1' / '1st' -> '1';  '2nd Semester' ... -> '2';  '' when blank */
function toSemesterValue(label) {
  if (!label) return '';
  const t = String(label).trim().toLowerCase();
  if (!t) return '';
  if (t === '1' || t.startsWith('1st')) return '1st';
  if (t === '2' || t.startsWith('2nd')) return '2nd';
  return t;
}

/** '1st' -> '1st Semester' (friendly label for the UI) */
function friendlySemester(value) {
  if (value === '1st' || value === '1st-semester' || value === '1st Semester') return '1st Semester';
  if (value === '2nd' || value === '2nd-semester' || value === '2nd Semester') return '2nd Semester';
  return value || '';
}

/** All school-year labels, newest first. */
async function listYearLabels() {
  const [rows] = await pool.query(
    "SELECT school_year FROM academic_years WHERE school_year IS NOT NULL AND school_year <> '' ORDER BY school_year DESC"
  );
  return rows.map((r) => r.school_year);
}

/** academic_id for a label, or null when blank/unknown (no filter). */
async function findAcademicId(label) {
  const y = (label || '').trim();
  if (!y) return null;
  const [rows] = await pool.execute('SELECT academic_id FROM academic_years WHERE school_year = ?', [y]);
  return rows.length ? rows[0].academic_id : null;
}

/** academic_id for a required label — creates the lookup row when missing. */
async function ensureAcademicId(label) {
  const y = (label || '').trim();
  if (!y) throw new Error('School year is required.');
  const existing = await findAcademicId(y);
  if (existing) return existing;

  // Parse "2026-2027" -> Aug 1 2026 .. Jun 30 2027; fall back to today's calendar.
  const m = /^(\d{4})-(\d{4})$/.exec(y);
  let start;
  if (m) {
    start = `${m[1]}-08-01`;
  } else {
    const now = new Date();
    start = `${now.getFullYear()}-08-01`;
  }
  const startYear = parseInt(String(start).slice(0, 4), 10);
  const end = `${startYear + 1}-06-30`;

  const [result] = await pool.execute(
    'INSERT INTO academic_years (school_year, start_date, end_date) VALUES (?,?,?)',
    [y, start, end]
  );
  return result.insertId;
}

module.exports = {
  currentSchoolYearLabel,
  currentSemesterValue,
  toSemesterValue,
  friendlySemester,
  listYearLabels,
  findAcademicId,
  ensureAcademicId,
};
