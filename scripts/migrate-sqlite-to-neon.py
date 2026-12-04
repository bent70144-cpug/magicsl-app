#!/usr/bin/env python3
"""One-shot migration: SQLite (db/custom.db) -> Neon Postgres.

Reads Document and CreditEntry rows from the local SQLite database used
during development and inserts them into the production Postgres database
(QUARTET_DB_URL from .env). Idempotent: existing ids are skipped.

Timestamps are stored as epoch-milliseconds in SQLite and converted to
timezone-aware UTC datetimes.
"""
import os
import sqlite3
import sys
from datetime import datetime, timezone

import psycopg

SQLITE_PATH = '/home/z/my-project/db/custom.db'


def neon_url() -> str:
    for line in open('/home/z/my-project/.env'):
        line = line.strip()
        if line.startswith('QUARTET_DB_URL='):
            url = line.split('=', 1)[1].strip().strip('"')
            return url
    raise SystemExit('QUARTET_DB_URL not found in .env')


def ts(ms) -> datetime:
    return datetime.fromtimestamp(int(ms) / 1000, tz=timezone.utc)


def main() -> None:
    con = sqlite3.connect(SQLITE_PATH)
    docs = con.execute(
        'SELECT id, type, title, prompt, audience, tone, language, content, createdAt, updatedAt FROM Document'
    ).fetchall()
    credits = con.execute(
        'SELECT id, delta, reason, createdAt FROM CreditEntry'
    ).fetchall()
    con.close()
    print(f'sqlite: {len(docs)} documents, {len(credits)} credit entries')

    url = neon_url()
    with psycopg.connect(url) as pg:
        with pg.cursor() as cur:
            inserted = skipped = 0
            for r in docs:
                cur.execute(
                    'SELECT 1 FROM "Document" WHERE id = %s', (r[0],)
                )
                if cur.fetchone():
                    skipped += 1
                    continue
                cur.execute(
                    '''INSERT INTO "Document" (id, type, title, prompt, audience, tone, language, content, "createdAt", "updatedAt")
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)''',
                    (r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], ts(r[8]), ts(r[9])),
                )
                inserted += 1
            c_ins = c_skip = 0
            for r in credits:
                cur.execute('SELECT 1 FROM "CreditEntry" WHERE id = %s', (r[0],))
                if cur.fetchone():
                    c_skip += 1
                    continue
                cur.execute(
                    'INSERT INTO "CreditEntry" (id, delta, reason, "createdAt") VALUES (%s, %s, %s, %s)',
                    (r[0], r[1], r[2], ts(r[3])),
                )
                c_ins += 1
        pg.commit()
        with pg.cursor() as cur:
            cur.execute('SELECT COUNT(*) FROM "Document"')
            print('postgres documents now:', cur.fetchone()[0])
            cur.execute('SELECT COUNT(*) FROM "CreditEntry"')
            print('postgres credit entries now:', cur.fetchone()[0])
    print(f'done: inserted {inserted} docs ({skipped} skipped), {c_ins} credits ({c_skip} skipped)')


if __name__ == '__main__':
    main()
