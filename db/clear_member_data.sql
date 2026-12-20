-- DESTRUCTIVE: permanently removes member data and member-linked history.
-- Back up the database before running this script.
-- Workout catalog entries, coaches, and studio settings are not deleted.
-- Deleting members also cascades to outreach_logs via its member foreign key.

USE dannysthenics;

START TRANSACTION;

-- Delete dependent rows first to respect foreign-key relationships.
DELETE FROM checkin_workouts;
DELETE FROM attendance_checkins;
DELETE FROM member_progress_logs;
DELETE FROM members;

COMMIT;
