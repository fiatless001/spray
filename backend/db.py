import os
import sqlite3
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row


class Connection:
    def __init__(self, raw):
        self.raw = raw

    def execute(self, sql, params=None):
        if sql == "BEGIN IMMEDIATE":
            sql = "SELECT pg_advisory_xact_lock(1)"
        try:
            return self.raw.execute(sql.replace("?", "%s"), params)
        except psycopg.IntegrityError as error:
            self.raw.rollback()
            raise sqlite3.IntegrityError(str(error)) from error


@contextmanager
def database_connection():
    with psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row, prepare_threshold=None) as raw:
        yield Connection(raw)


def initialize_database():
    with database_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS parties (
                code TEXT PRIMARY KEY,
                celebrant_wallet TEXT NOT NULL,
                created_at TEXT NOT NULL,
                host_name TEXT,
                party_name TEXT,
                ended_at TEXT,
                currency TEXT NOT NULL DEFAULT 'NGN',
                rowid BIGSERIAL
            );
            ALTER TABLE parties ADD COLUMN IF NOT EXISTS host_name TEXT;
            ALTER TABLE parties ADD COLUMN IF NOT EXISTS party_name TEXT;
            ALTER TABLE parties ADD COLUMN IF NOT EXISTS ended_at TEXT;
            ALTER TABLE parties ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'NGN';
            CREATE TABLE IF NOT EXISTS guests (
                id BIGSERIAL PRIMARY KEY,
                party_code TEXT NOT NULL REFERENCES parties(code),
                display_name TEXT NOT NULL,
                joined_at TEXT NOT NULL,
                wallet_address TEXT
            );
            ALTER TABLE guests ADD COLUMN IF NOT EXISTS wallet_address TEXT;
            CREATE TABLE IF NOT EXISTS payment_quotes (
                quote_id TEXT PRIMARY KEY,
                party_code TEXT NOT NULL REFERENCES parties(code),
                display_name TEXT NOT NULL,
                payer_wallet TEXT NOT NULL,
                celebrant_wallet TEXT NOT NULL,
                amount_ngn BIGINT NOT NULL,
                rate_ngn_per_sol TEXT NOT NULL,
                amount_lamports BIGINT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                currency TEXT NOT NULL DEFAULT 'NGN',
                fiat_amount TEXT,
                party_amount TEXT,
                rate_used TEXT
            );
            ALTER TABLE payment_quotes ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'NGN';
            ALTER TABLE payment_quotes ADD COLUMN IF NOT EXISTS fiat_amount TEXT;
            ALTER TABLE payment_quotes ADD COLUMN IF NOT EXISTS party_amount TEXT;
            ALTER TABLE payment_quotes ADD COLUMN IF NOT EXISTS rate_used TEXT;
            CREATE TABLE IF NOT EXISTS payments (
                signature TEXT PRIMARY KEY,
                quote_id TEXT NOT NULL UNIQUE REFERENCES payment_quotes(quote_id),
                status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected')),
                confirmed_at TEXT,
                currency TEXT NOT NULL DEFAULT 'NGN',
                fiat_amount TEXT,
                party_amount TEXT,
                rate_used TEXT,
                rowid BIGSERIAL
            );
            ALTER TABLE payments ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'NGN';
            ALTER TABLE payments ADD COLUMN IF NOT EXISTS fiat_amount TEXT;
            ALTER TABLE payments ADD COLUMN IF NOT EXISTS party_amount TEXT;
            ALTER TABLE payments ADD COLUMN IF NOT EXISTS rate_used TEXT;
            UPDATE payment_quotes
            SET fiat_amount = COALESCE(fiat_amount, amount_ngn::TEXT),
                party_amount = COALESCE(party_amount, amount_ngn::TEXT),
                rate_used = COALESCE(rate_used, rate_ngn_per_sol);
            UPDATE payments AS p
            SET currency = COALESCE(p.currency, q.currency, 'NGN'),
                fiat_amount = COALESCE(p.fiat_amount, q.fiat_amount),
                party_amount = COALESCE(p.party_amount, q.party_amount),
                rate_used = COALESCE(p.rate_used, q.rate_used)
            FROM payment_quotes AS q
            WHERE q.quote_id = p.quote_id
                AND (p.fiat_amount IS NULL OR p.party_amount IS NULL OR p.rate_used IS NULL);
        """)