"""Generate and optionally insert deterministic mock attendance for analytics testing."""

from __future__ import annotations

import argparse
import os
import re
import zlib
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from pathlib import Path
from time import sleep

START_DATE = date(2026, 5, 1)
END_DATE = date(2026, 10, 31)
MOCK_PF_ID_PREFIX = "MOCK-AN-2026-"
MOCK_INGRESS_GATE = "MOCK DATA"
MOCK_CLASS_NAME = "Analytics Mock Session"
MEMBER_CREATED_AT = datetime(2026, 4, 1, 9, 0)
CHECKIN_BATCH_SIZE = 25
PAUSE_BETWEEN_BATCHES_SECONDS = 0.5


@dataclass(frozen=True)
class MockCheckIn:
    pf_id: str
    session_date: date
    checked_in_at: datetime


def stable_hash(*values: object) -> int:
    value = "|".join(str(part) for part in values).encode("utf-8")
    return zlib.crc32(value) & 0xFFFFFFFF


def pf_id_for(member_number: int) -> str:
    return f"{MOCK_PF_ID_PREFIX}{member_number:02d}"


def last_attendance_date(member_number: int) -> date:
    stop_dates = {
        8: date(2026, 9, 30),
        9: date(2026, 8, 31),
        10: date(2026, 10, 10),
    }
    return stop_dates.get(member_number, END_DATE)


def mock_member_rows() -> list[tuple[object, ...]]:
    return [
        (
            pf_id_for(number),
            f"Analytics Member {number:02d} - Mock",
            f"MK{number:02d}",
            f"+1-555-260-{number:04d}",
            "Mock Analytics",
            0,
            0,
            1,
            MEMBER_CREATED_AT,
        )
        for number in range(1, 11)
    ]


def hour_for_roll(roll: int) -> int:
    if roll < 4000:
        return 7
    if roll < 7000:
        return 18
    if roll < 7750:
        return 6
    if roll < 8500:
        return 8
    if roll < 9250:
        return 19
    return 20


def generate_checkins() -> list[MockCheckIn]:
    checkins: list[MockCheckIn] = []

    for member_number in range(1, 11):
        pf_id = pf_id_for(member_number)
        stop_date = last_attendance_date(member_number)
        dates_by_week: dict[int, list[date]] = {}
        current_date = START_DATE

        while current_date <= min(END_DATE, stop_date):
            if current_date.weekday() < 6:
                iso_week = current_date.isocalendar()
                week_key = iso_week.year * 100 + iso_week.week
                dates_by_week.setdefault(week_key, []).append(current_date)
            current_date += timedelta(days=1)

        for week_key, available_dates in dates_by_week.items():
            weekly_target = 2 + stable_hash(pf_id, week_key, "visits") % 4
            selected_dates = sorted(
                available_dates,
                key=lambda day: (stable_hash(pf_id, day.isoformat(), "day"), day),
            )[:weekly_target]

            for session_date in selected_dates:
                hour_roll = stable_hash(pf_id, session_date.isoformat(), "hour") % 10_000
                minute = stable_hash(pf_id, session_date.isoformat(), "minute") % 60
                second = stable_hash(pf_id, session_date.isoformat(), "second") % 60
                checkins.append(
                    MockCheckIn(
                        pf_id=pf_id,
                        session_date=session_date,
                        checked_in_at=datetime.combine(
                            session_date,
                            time(hour_for_roll(hour_roll), minute, second),
                        ),
                    )
                )

    return checkins


def load_mysql_env() -> Path | None:
    script_dir = Path(__file__).resolve().parent
    env_file = next(
        (
            candidate
            for candidate in (script_dir / ".env", script_dir.parent / ".env")
            if candidate.is_file()
        ),
        None,
    )
    if env_file is None:
        return None

    for raw_line in env_file.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()

        key, separator, value = line.partition("=")
        key = key.strip()
        if not separator or not key.startswith("MYSQL_"):
            continue
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            continue

        value = value.strip()
        if len(value) >= 2 and value[0] in ("'", '"'):
            quote = value[0]
            closing_quote = value.rfind(quote)
            if closing_quote > 0:
                value = value[1:closing_quote]
        else:
            value = re.sub(r"\s+#.*$", "", value).strip()

        os.environ.setdefault(key, value)

    return env_file


def connect_mysql():
    try:
        import mysql.connector
    except ImportError as exc:
        raise RuntimeError(
            "MySQL Connector/Python is required. Install it with "
            "`python -m pip install mysql-connector-python`."
        ) from exc

    host = os.getenv("MYSQL_HOST", "").strip()
    user = os.getenv("MYSQL_USER", "").strip()
    if not host or not user:
        raise RuntimeError(
            "Set MYSQL_HOST and MYSQL_USER in db/.env, the repository .env, "
            "or the process environment."
        )

    try:
        port = int(os.getenv("MYSQL_PORT", "3306"))
    except ValueError as exc:
        raise RuntimeError("MYSQL_PORT must be a valid port number.") from exc

    config: dict[str, object] = {
        "host": host,
        "port": port,
        "user": user,
        "password": os.getenv("MYSQL_PASSWORD", ""),
        "database": os.getenv("MYSQL_DATABASE", "dannysthenics").strip(),
        "connection_timeout": 10,
    }

    if os.getenv("MYSQL_SSL", "").strip().lower() == "true":
        ssl_ca = os.getenv("MYSQL_SSL_CA", "").strip()
        if not ssl_ca:
            try:
                import certifi
            except ImportError as exc:
                raise RuntimeError(
                    "TLS verification needs a CA bundle. Set MYSQL_SSL_CA in "
                    ".env or install certifi with `python -m pip install certifi`."
                ) from exc
            ssl_ca = certifi.where()

        config["ssl_disabled"] = False
        config["ssl_ca"] = ssl_ca
        config["ssl_verify_cert"] = True
        config["ssl_verify_identity"] = True

    return mysql.connector.connect(**config)


def insert_mock_data() -> None:
    connection = connect_mysql()
    pf_ids = [pf_id_for(number) for number in range(1, 11)]
    checkins = generate_checkins()

    try:
        connection.start_transaction()
        with connection.cursor() as cursor:
            cursor.executemany(
                """
                INSERT INTO members
                  (pf_id, full_name, initials, phone, tier, credits_remaining,
                   is_morning_batch, is_active, created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE pf_id = VALUES(pf_id)
                """,
                mock_member_rows(),
            )
            sleep(PAUSE_BETWEEN_BATCHES_SECONDS)

            placeholders = ", ".join(["%s"] * len(pf_ids))
            cursor.execute(
                f"SELECT id, pf_id FROM members WHERE pf_id IN ({placeholders})",
                pf_ids,
            )
            member_ids = {pf_id: member_id for member_id, pf_id in cursor.fetchall()}
            if set(member_ids) != set(pf_ids):
                raise RuntimeError("Could not resolve all 10 mock member records.")

            checkin_rows = [
                (
                    member_ids[checkin.pf_id],
                    checkin.session_date,
                    checkin.checked_in_at,
                    MOCK_INGRESS_GATE,
                    MOCK_CLASS_NAME,
                )
                for checkin in checkins
            ]
            insert_checkins_sql = """
                INSERT IGNORE INTO attendance_checkins
                  (member_id, session_date, checked_in_at, ingress_gate,
                   workout_class_name, credit_deducted)
                VALUES (%s, %s, %s, %s, %s, 0)
            """
            total_batches = (
                len(checkin_rows) + CHECKIN_BATCH_SIZE - 1
            ) // CHECKIN_BATCH_SIZE
            for batch_index, batch_start in enumerate(
                range(0, len(checkin_rows), CHECKIN_BATCH_SIZE),
                start=1,
            ):
                batch = checkin_rows[batch_start : batch_start + CHECKIN_BATCH_SIZE]
                cursor.executemany(insert_checkins_sql, batch)
                print(
                    f"Inserted check-in batch {batch_index}/{total_batches} "
                    f"({len(batch)} records)."
                )
                if batch_index < total_batches:
                    sleep(PAUSE_BETWEEN_BATCHES_SECONDS)

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    print(f"Inserted or confirmed 10 mock members; generated {len(checkins)} check-ins.")
    print("Existing member/date check-ins were left unchanged.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--confirm-beta-write",
        action="store_true",
        help="Connect to MySQL and insert the mock records.",
    )
    args = parser.parse_args()

    checkins = generate_checkins()
    if not args.confirm_beta_write:
        print("Dry run only; no database connection or writes were made.")
        print(f"Would create 10 mock members and {len(checkins)} check-ins.")
        print(f"Date range: {START_DATE} through {END_DATE}.")
        print("Add --confirm-beta-write to proceed to the confirmation prompt.")
        return

    env_file = load_mysql_env()
    if env_file:
        print(f"Loaded MySQL settings from {env_file}.")
    else:
        print("No .env file found; using existing process environment variables.")

    host = os.getenv("MYSQL_HOST", "").strip()
    database = os.getenv("MYSQL_DATABASE", "dannysthenics").strip()
    print(f"Target database: {database} on {host or '(MYSQL_HOST not set)'}")
    confirmation = input("Type INSERT MOCK DATA to continue: ")
    if confirmation != "INSERT MOCK DATA":
        print("Cancelled; no database writes were made.")
        return

    insert_mock_data()


if __name__ == "__main__":
    main()
