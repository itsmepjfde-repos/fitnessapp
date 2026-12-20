-- Run once after db/add_workouts_table.sql against an existing database.
-- Adds the new active categories, preserves legacy tags as inactive, and
-- changes check-in tags to reference the workouts catalog. TiDB cannot change
-- the workout_key type while it is part of the clustered primary key, so the
-- association table is copied and swapped.

INSERT IGNORE INTO workouts (workout_key, label, sort_order, is_active) VALUES
  ('core', 'Core', 8, 1),
  ('weight_training', 'Weight Training', 9, 1),
  ('agility', 'Agility', 90, 0),
  ('flexibility', 'Flexibility', 91, 0);

UPDATE workouts
SET is_active = 0
WHERE workout_key IN ('agility', 'flexibility');

-- Remove invalid empty enum values left by ignored legacy workout inserts.
DELETE FROM checkin_workouts
WHERE workout_key = '';

CREATE TABLE checkin_workouts_catalog_migration (
  checkin_id BIGINT UNSIGNED NOT NULL,
  workout_key VARCHAR(64) NOT NULL,
  completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (checkin_id, workout_key),
  KEY idx_checkin_workouts_key (workout_key),
  CONSTRAINT fk_checkin_workouts_migration_checkin
    FOREIGN KEY (checkin_id) REFERENCES attendance_checkins (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_checkin_workouts_migration_workout
    FOREIGN KEY (workout_key) REFERENCES workouts (workout_key)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO checkin_workouts_catalog_migration
  (checkin_id, workout_key, completed_at)
SELECT checkin_id, workout_key, completed_at
FROM checkin_workouts;

RENAME TABLE
  checkin_workouts TO checkin_workouts_pre_catalog_migration,
  checkin_workouts_catalog_migration TO checkin_workouts;

DROP TABLE checkin_workouts_pre_catalog_migration;
