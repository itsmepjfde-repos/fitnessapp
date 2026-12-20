-- Run once against an existing database:
--   mysql -u <user> -p <database> < db/add_attendance_trainer_comment.sql

ALTER TABLE attendance_checkins
  ADD COLUMN trainer_comment VARCHAR(500) NULL AFTER ingress_gate;
