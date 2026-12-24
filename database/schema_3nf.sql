-- ============================================================================
--  OrgFeeSystem Web — 3NF Database Schema (MySQL / MariaDB, XAMPP compatible)
--  Database: school_org_3nf
--
--  How this design satisfies Third Normal Form (3NF)
--  ------------------------------------------------------------------
--  1NF: every column holds a single atomic value (no lists, no CSV values).
--  2NF: every non-key column depends on the WHOLE key of its table
--       (all tables use single-column surrogate PKs, so partial dependency
--       is impossible).
--  3NF: no non-key column depends on another non-key column:
--       - fee names / official prices live ONLY in fee_catalog.
--         fee_assessments stores `amount` as a point-in-time snapshot of what
--         the student was charged (a fact about the assessment event itself,
--         not a copy of the catalog price).
--       - department names live ONLY in departments; organizations reference
--         them by dep_id (the old `academic_year` text column on
--         fees/expenses/receipts is gone — everything points to
--         academic_years by academic_id).
--       - person contact data (email, phone) lives ONLY on members — the old
--         students.email duplication was removed.
--       - student academic data (school id, names, section, department,
--         enrollment year) lives ONLY on students.
--       - login data (username, password hash, flags) lives ONLY on users.
--       - membership data (organization, role) lives ONLY on org_memberships.
--  audit_log keeps NO foreign keys on purpose (same as the desktop app):
--  history must outlive the actor rows it refers to.
--
--  Semester values were unified into one domain: ENUM('1st','2nd').
--  The API maps these to friendly labels ("1st Semester").
--
--  Auto-fee charging (the old trg_students_auto_fees trigger) is now done by
--  the Express API inside the same transaction that creates a student, so it
--  works identically under Docker and XAMPP without DELIMITER tricks.
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `school_org_3nf`
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `school_org_3nf`;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS `audit_log`;
DROP TABLE IF EXISTS `receipt_items`;
DROP TABLE IF EXISTS `payment_receipts`;
DROP TABLE IF EXISTS `fee_assessments`;
DROP TABLE IF EXISTS `fee_catalog`;
DROP TABLE IF EXISTS `expenses`;
DROP TABLE IF EXISTS `org_memberships`;
DROP TABLE IF EXISTS `users`;
DROP TABLE IF EXISTS `members`;
DROP TABLE IF EXISTS `students`;
DROP TABLE IF EXISTS `organizations`;
DROP TABLE IF EXISTS `departments`;
DROP TABLE IF EXISTS `academic_years`;
SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. departments — college departments
-- ----------------------------------------------------------------------------
CREATE TABLE `departments` (
  `dep_id`   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `dep_name` VARCHAR(60)  NOT NULL,
  `dep_code` VARCHAR(20)  NOT NULL,
  PRIMARY KEY (`dep_id`),
  UNIQUE KEY `uq_dep_name` (`dep_name`),
  UNIQUE KEY `uq_dep_code` (`dep_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. academic_years — school-year lookup (e.g. 2026-2027)
-- ----------------------------------------------------------------------------
CREATE TABLE `academic_years` (
  `academic_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `school_year` VARCHAR(20) NOT NULL,
  `start_date`  DATE        NOT NULL,
  `end_date`    DATE        NOT NULL,
  PRIMARY KEY (`academic_id`),
  UNIQUE KEY `uq_school_year` (`school_year`),
  CONSTRAINT `chk_academic_dates` CHECK (`end_date` > `start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. organizations — student organizations (optionally scoped to a department)
-- ----------------------------------------------------------------------------
CREATE TABLE `organizations` (
  `org_id`     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `org_name`   VARCHAR(100) NOT NULL,
  `org_code`   VARCHAR(20)  NOT NULL,
  `description` VARCHAR(250) DEFAULT NULL,
  `dep_id`     INT UNSIGNED DEFAULT NULL,
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (`org_id`),
  UNIQUE KEY `uq_org_code` (`org_code`),
  KEY `idx_org_dep` (`dep_id`),
  CONSTRAINT `fk_org_department`
    FOREIGN KEY (`dep_id`) REFERENCES `departments` (`dep_id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_org_active` CHECK (`is_active` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. students — academic record of a student
--    (contact data like email/phone lives on `members`, not here)
-- ----------------------------------------------------------------------------
CREATE TABLE `students` (
  `student_id`  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `school_id`   VARCHAR(20)  NOT NULL,
  `first_name`  VARCHAR(50)  NOT NULL,
  `last_name`   VARCHAR(50)  NOT NULL,
  `dep_id`      INT UNSIGNED NOT NULL,
  `section`     VARCHAR(10)  DEFAULT NULL,
  `academic_id` INT UNSIGNED DEFAULT NULL COMMENT 'Enrollment school year; NULL for pre-system students',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`student_id`),
  UNIQUE KEY `uq_school_id` (`school_id`),
  KEY `idx_student_dep` (`dep_id`),
  KEY `idx_student_academic` (`academic_id`),
  CONSTRAINT `fk_student_department`
    FOREIGN KEY (`dep_id`) REFERENCES `departments` (`dep_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_student_academic_year`
    FOREIGN KEY (`academic_id`) REFERENCES `academic_years` (`academic_id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. members — the person behind an account (staff or student)
--    One member optionally links to one student record.
-- ----------------------------------------------------------------------------
CREATE TABLE `members` (
  `member_id`   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name`   VARCHAR(80)  NOT NULL,
  `email`       VARCHAR(100) DEFAULT NULL,
  `phone`       VARCHAR(30)  DEFAULT NULL,
  `bio`         VARCHAR(250) DEFAULT NULL,
  `avatar_color` VARCHAR(7)  NOT NULL DEFAULT '#0e7490',
  `student_id`  INT UNSIGNED DEFAULT NULL COMMENT 'Set when the member is a student',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`member_id`),
  UNIQUE KEY `uq_member_student` (`student_id`),
  CONSTRAINT `fk_member_student`
    FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. users — login credentials only (1:1 with members)
-- ----------------------------------------------------------------------------
CREATE TABLE `users` (
  `user_id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username`            VARCHAR(50)  NOT NULL,
  `password_hash`       VARCHAR(100) NOT NULL,
  `member_id`           INT UNSIGNED NOT NULL,
  `is_active`           TINYINT(1)   NOT NULL DEFAULT 1,
  `must_change_password` TINYINT(1)  NOT NULL DEFAULT 0,
  `created_at`          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_username` (`username`),
  UNIQUE KEY `uq_user_member` (`member_id`),
  CONSTRAINT `fk_user_member`
    FOREIGN KEY (`member_id`) REFERENCES `members` (`member_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_user_flags`
    CHECK (`is_active` IN (0, 1) AND `must_change_password` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. org_memberships — membership of a member in an organization with a role
--    Students hold a STUDENT membership with org_id = NULL (not org members).
-- ----------------------------------------------------------------------------
CREATE TABLE `org_memberships` (
  `membership_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `member_id`     INT UNSIGNED NOT NULL,
  `org_id`        INT UNSIGNED DEFAULT NULL,
  `role` ENUM('ADMIN','TREASURER','AUDITOR','STUDENT') NOT NULL,
  PRIMARY KEY (`membership_id`),
  UNIQUE KEY `uq_member_org` (`member_id`, `org_id`),
  KEY `idx_membership_org` (`org_id`),
  CONSTRAINT `fk_membership_member`
    FOREIGN KEY (`member_id`) REFERENCES `members` (`member_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_membership_org`
    FOREIGN KEY (`org_id`) REFERENCES `organizations` (`org_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. fee_catalog — fee templates per organization + school year + semester.
--    This is the ONLY place fee names and official prices are stored.
-- ----------------------------------------------------------------------------
CREATE TABLE `fee_catalog` (
  `fee_id`      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `org_id`      INT UNSIGNED NOT NULL,
  `academic_id` INT UNSIGNED NOT NULL,
  `fee_name`    VARCHAR(60)  NOT NULL,
  `amount`      DECIMAL(10,2) NOT NULL,
  `semester`    ENUM('1st','2nd') NOT NULL,
  PRIMARY KEY (`fee_id`),
  UNIQUE KEY `uq_fee_template` (`org_id`, `academic_id`, `fee_name`, `semester`),
  KEY `idx_fee_catalog_academic` (`academic_id`),
  CONSTRAINT `fk_fee_org`
    FOREIGN KEY (`org_id`) REFERENCES `organizations` (`org_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_fee_academic`
    FOREIGN KEY (`academic_id`) REFERENCES `academic_years` (`academic_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_fee_amount` CHECK (`amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. fee_assessments — one row per student charged with a catalog fee.
--    `amount` is the price snapshot AT CHARGE TIME (the assessment event's own
--    fact). Status is derived: paid when amount_paid >= amount.
-- ----------------------------------------------------------------------------
CREATE TABLE `fee_assessments` (
  `assessment_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `fee_id`        INT UNSIGNED NOT NULL,
  `student_id`    INT UNSIGNED NOT NULL,
  `amount`        DECIMAL(10,2) NOT NULL,
  `amount_paid`   DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `charged_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`assessment_id`),
  KEY `idx_assess_fee` (`fee_id`),
  KEY `idx_assess_student` (`student_id`),
  KEY `idx_assess_student_fee` (`student_id`, `fee_id`),
  CONSTRAINT `fk_assess_fee`
    FOREIGN KEY (`fee_id`) REFERENCES `fee_catalog` (`fee_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_assess_student`
    FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_assess_amounts` CHECK (`amount` >= 0 AND `amount_paid` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. payment_receipts — receipt header (one per payment session)
-- ----------------------------------------------------------------------------
CREATE TABLE `payment_receipts` (
  `receipt_id`     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `receipt_no`     VARCHAR(30)  NOT NULL,
  `student_id`     INT UNSIGNED NOT NULL,
  `org_id`         INT UNSIGNED NOT NULL,
  `total_amount`   DECIMAL(10,2) NOT NULL,
  `payment_date`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `received_by_member_id` INT UNSIGNED DEFAULT NULL COMMENT 'Treasurer who recorded the payment',
  `academic_id`    INT UNSIGNED NOT NULL,
  PRIMARY KEY (`receipt_id`),
  UNIQUE KEY `uq_receipt_no` (`receipt_no`),
  KEY `idx_receipt_student` (`student_id`),
  KEY `idx_receipt_org` (`org_id`),
  KEY `idx_receipt_date` (`payment_date`),
  CONSTRAINT `fk_receipt_student`
    FOREIGN KEY (`student_id`) REFERENCES `students` (`student_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_receipt_org`
    FOREIGN KEY (`org_id`) REFERENCES `organizations` (`org_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_receipt_receiver`
    FOREIGN KEY (`received_by_member_id`) REFERENCES `members` (`member_id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_receipt_academic`
    FOREIGN KEY (`academic_id`) REFERENCES `academic_years` (`academic_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_receipt_total` CHECK (`total_amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 11. receipt_items — fee lines covered by one receipt
-- ----------------------------------------------------------------------------
CREATE TABLE `receipt_items` (
  `item_id`       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `receipt_id`    INT UNSIGNED NOT NULL,
  `assessment_id` INT UNSIGNED NOT NULL,
  `amount_paid`   DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (`item_id`),
  KEY `idx_item_receipt` (`receipt_id`),
  KEY `idx_item_assessment` (`assessment_id`),
  CONSTRAINT `fk_item_receipt`
    FOREIGN KEY (`receipt_id`) REFERENCES `payment_receipts` (`receipt_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_item_assessment`
    FOREIGN KEY (`assessment_id`) REFERENCES `fee_assessments` (`assessment_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 12. expenses — money spent by an organization
-- ----------------------------------------------------------------------------
CREATE TABLE `expenses` (
  `expense_id`    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `expense_name`  VARCHAR(60)  NOT NULL,
  `reference_no`  VARCHAR(50)  NOT NULL,
  `amount`        DECIMAL(10,2) NOT NULL,
  `org_id`        INT UNSIGNED NOT NULL,
  `recorded_by_member_id` INT UNSIGNED NOT NULL,
  `expense_date`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `semester`      ENUM('1st','2nd') NOT NULL,
  `academic_id`   INT UNSIGNED NOT NULL,
  PRIMARY KEY (`expense_id`),
  UNIQUE KEY `uq_expense_ref` (`reference_no`),
  KEY `idx_expense_org` (`org_id`),
  KEY `idx_expense_date` (`expense_date`),
  KEY `idx_expense_academic` (`academic_id`),
  CONSTRAINT `fk_expense_org`
    FOREIGN KEY (`org_id`) REFERENCES `organizations` (`org_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_expense_member`
    FOREIGN KEY (`recorded_by_member_id`) REFERENCES `members` (`member_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_expense_academic`
    FOREIGN KEY (`academic_id`) REFERENCES `academic_years` (`academic_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_expense_amount` CHECK (`amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 13. audit_log — append-only trail (no FKs by design, history outlives actors)
-- ----------------------------------------------------------------------------
CREATE TABLE `audit_log` (
  `log_id`        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `log_time`      DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actor_username` VARCHAR(50) DEFAULT NULL,
  `actor_role`    VARCHAR(20)  DEFAULT NULL,
  `org_id`        INT UNSIGNED DEFAULT NULL,
  `org_code`      VARCHAR(20)  DEFAULT NULL,
  `action`        VARCHAR(50)  NOT NULL,
  `details`       VARCHAR(500) DEFAULT NULL,
  PRIMARY KEY (`log_id`),
  KEY `idx_audit_time` (`log_time`),
  KEY `idx_audit_action` (`action`),
  KEY `idx_audit_actor` (`actor_username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Append-only audit trail. No FKs by design.';

-- ============================================================================
--  SEED DATA  (same reference data as the desktop database)
-- ============================================================================

INSERT INTO `departments` (`dep_id`, `dep_name`, `dep_code`) VALUES
(1, 'Information Technology', 'BSIT'),
(2, 'Manufacturing Engineering Tech', 'BSMET'),
(3, 'Energy System and Management', 'BSESM'),
(4, 'Technology Communication Management', 'BSTCM'),
(5, 'Naval Architecture and Marine Engineering', 'BSNAME');

INSERT INTO `academic_years` (`academic_id`, `school_year`, `start_date`, `end_date`) VALUES
(1, '2026-2027', '2026-08-01', '2027-06-30'),
(2, '2027-2028', '2027-08-01', '2028-06-30');

INSERT INTO `organizations` (`org_id`, `org_name`, `org_code`, `description`, `dep_id`, `is_active`) VALUES
(1, 'PFSA', 'PFSA', 'Parent- Faculty and Staff Association fee collected during student enrollment.', NULL, 1),
(2, 'The Cache Publication', 'TC', 'Student writers and contributors covering major campus activities.', NULL, 1),
(3, 'INSURANCE', 'INSRNC', 'Student insurance handled via partnered non-life insurance providers.', NULL, 1),
(4, 'University Student Government', 'USG', 'Represents the student body and leads campus-wide activities.', NULL, 1),
(5, 'Society of Computer Enthusiasts', 'SOCE', 'Official student organization under the Department of Information Technology.', 1, 1),
(6, 'Technology Communication Management Society', 'TCMS', 'Focuses on communication skills, student engagement, and campus events.', 4, 1),
(7, 'Society of Naval Architecture and Marine Engineering Students', 'SONAMES', 'Official student body organization for the BSNAME department.', 5, 1),
(8, 'BSESM Org.', 'BSESM', 'BSESM students participate in departmental academic activities and governance.', 3, 1);

-- Demo organization accounts (bcrypt-hashed passwords, cost 10)
--   soce-admin / admin123      (ADMIN of SOCE)
--   soce-treasurer / treasurer123 (TREASURER of SOCE)
--   soce-auditor / auditor123  (AUDITOR of SOCE)
INSERT INTO `members` (`member_id`, `full_name`, `email`, `avatar_color`) VALUES
(1, 'SOCE Administrator', 'admin@soce.edu', '#0e7490'),
(2, 'Lelouch Treasurer', 'treasurer@soce.edu', '#7c3aed'),
(3, 'Arthur Cotmaya', 'auditor@soce.edu', '#b45309');

INSERT INTO `users` (`user_id`, `username`, `password_hash`, `member_id`, `is_active`, `must_change_password`) VALUES
(1, 'soce-admin',     '$2a$10$3FPYut/krHl1ePTLo5BPBeExVNFKWWNmholJxyRs8LdWT5UFeVhKW', 1, 1, 0),
(2, 'soce-treasurer', '$2a$10$GLngFQRnaC47l/vFgm7hIe.5n4TWtBMeXwssYCxCVnfOLb5nG8rie', 2, 1, 0),
(3, 'soce-auditor',   '$2a$10$pcUBFWcHH5gdrwJsW5ApJeobaHvirqIWsm7AVyPYnifmfDG7A2xBO', 3, 1, 0);

INSERT INTO `org_memberships` (`member_id`, `org_id`, `role`) VALUES
(1, 5, 'ADMIN'),
(2, 5, 'TREASURER'),
(3, 5, 'AUDITOR');

-- Sample students (the login username of a student is their school_id)
INSERT INTO `students` (`student_id`, `school_id`, `first_name`, `last_name`, `dep_id`, `section`, `academic_id`) VALUES
(1, '2026200301', 'Adrian',   'Santos', 1, '1A', 1),
(2, '2026200302', 'Bianca',   'Reyes',  1, '1A', 1),
(3, '2026200303', 'Carlo',    'Garcia', 1, '1A', 1),
(4, '2026200304', 'Denise',   'Cruz',   1, '1A', 1),
(5, '2026200305', 'Ethan',    'Mendoza',1, '1A', 1),
(6, '2026200311', 'Kevin',    'Torres', 1, '2A', 1),
(7, '2026200405', 'Layla',    'Cabeltez',1,'1A', 1),
(8, '2026200407', 'Gwyneth Lyn', 'Rodriguez', 1, '1B', 2);

-- Student login: 2026200301 / password (must change on first login)
INSERT INTO `members` (`member_id`, `full_name`, `email`, `student_id`) VALUES
(10, 'Adrian Santos', 'adrian.santos@student.edu', 1);

INSERT INTO `users` (`user_id`, `username`, `password_hash`, `member_id`, `is_active`, `must_change_password`) VALUES
(10, '2026200301', '$2a$10$nv7N9NTMVgHlDkkdheG1Uuco/yCCW2GlJQUqvKrFw9MfBTK2UBLL.', 10, 1, 1);

INSERT INTO `org_memberships` (`member_id`, `org_id`, `role`) VALUES
(10, NULL, 'STUDENT');

-- Fee templates (SOCE = department-scoped org; PFSA = school-wide org)
INSERT INTO `fee_catalog` (`fee_id`, `org_id`, `academic_id`, `fee_name`, `amount`, `semester`) VALUES
(1, 5, 1, 'Application fee', 100.00, '1st'),
(2, 5, 1, 'Acquaintance Fee', 200.00, '1st'),
(3, 5, 1, 'Insurance',        100.00, '1st'),
(4, 1, 1, 'PFSA Fee',         100.00, '1st'),
(5, 1, 1, 'Miscellaneous',    150.00, '1st');

-- Charge the demo students (SOCE fees only hit BSIT students; PFSA hits all)
INSERT INTO `fee_assessments` (`fee_id`, `student_id`, `amount`, `amount_paid`) VALUES
(1, 1, 100.00, 100.00),  -- Adrian paid Application fee
(2, 1, 200.00, 200.00),  -- Adrian paid Acquaintance fee
(3, 1, 100.00, 0.00),
(1, 2, 100.00, 0.00),
(2, 2, 200.00, 0.00),
(3, 2, 100.00, 0.00),
(1, 3, 100.00, 0.00),
(2, 3, 200.00, 0.00),
(3, 3, 100.00, 0.00),
(4, 1, 100.00, 100.00),
(4, 2, 100.00, 0.00),
(4, 3, 100.00, 0.00),
(5, 1, 150.00, 0.00),
(5, 2, 150.00, 0.00),
(5, 3, 150.00, 0.00);

-- Two sample receipts for SOCE (treasurer member_id = 2)
INSERT INTO `payment_receipts` (`receipt_id`, `receipt_no`, `student_id`, `org_id`, `total_amount`, `payment_date`, `received_by_member_id`, `academic_id`) VALUES
(1, 'SOCE-100001-101', 1, 5, 300.00, '2026-12-10 10:00:00', 2, 1),
(2, 'PFSA-100002-102', 1, 1, 100.00, '2026-12-11 14:30:00', 2, 1);

INSERT INTO `receipt_items` (`receipt_id`, `assessment_id`, `amount_paid`) VALUES
(1, 1, 100.00),
(1, 2, 200.00),
(2, 10, 100.00);

-- One sample expense for SOCE
INSERT INTO `expenses` (`expense_id`, `expense_name`, `reference_no`, `amount`, `org_id`, `recorded_by_member_id`, `expense_date`, `semester`, `academic_id`) VALUES
(1, 'Christmas party expense', 'EXP-100001-201', 200.00, 5, 3, '2026-12-12 15:00:00', '1st', 1);
