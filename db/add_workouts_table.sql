-- Run once against an existing database:
--   mysql -u <user> -p <database> < db/add_workouts_table.sql

CREATE TABLE IF NOT EXISTS workouts (
  workout_key VARCHAR(64) NOT NULL,
  label VARCHAR(100) NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (workout_key),
  KEY idx_workouts_active_order (is_active, sort_order)
) ENGINE=InnoDB;

INSERT IGNORE INTO workouts (workout_key, label, sort_order, is_active) VALUES
  ('mobility', 'Mobility', 1, 1),
  ('stability', 'Stability', 2, 1),
  ('speed_training', 'Speed training', 3, 1),
  ('interval_training', 'Interval training', 4, 1),
  ('hit_training', 'Hit training', 5, 1),
  ('cross_fit', 'Cross Fit', 6, 1),
  ('pain_management', 'Pain Management', 7, 1),
  ('core', 'Core', 8, 1),
  ('weight_training', 'Weight Training', 9, 1),
  ('agility', 'Agility', 90, 0),
  ('flexibility', 'Flexibility', 91, 0);
