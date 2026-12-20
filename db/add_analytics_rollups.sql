-- Run once against an existing database before using the analytics API:
--   mysql -u <user> -p <database> < db/add_analytics_rollups.sql

CREATE TABLE IF NOT EXISTS analytics_hourly_rollups (
  month_start DATE NOT NULL,
  hour_of_day TINYINT UNSIGNED NOT NULL,
  checkin_count INT UNSIGNED NOT NULL DEFAULT 0,
  attended_days SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  average_checkins DECIMAL(10, 4) NOT NULL DEFAULT 0,
  PRIMARY KEY (month_start, hour_of_day)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS analytics_member_status_rollups (
  month_start DATE NOT NULL,
  active_count INT UNSIGNED NOT NULL DEFAULT 0,
  at_risk_count INT UNSIGNED NOT NULL DEFAULT 0,
  inactive_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (month_start)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS analytics_refresh_state (
  id TINYINT UNSIGNED NOT NULL,
  refreshed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;
