-- Run once against an existing dannysthenics database.
-- Adds the member fields provided by the replacement spreadsheet.

USE dannysthenics;

ALTER TABLE members
  ADD COLUMN date_of_birth DATE NULL,
  ADD COLUMN age TINYINT UNSIGNED NULL,
  ADD COLUMN gender VARCHAR(20) NULL,
  ADD COLUMN date_of_joining DATE NULL;
