import os
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_CEILING
from typing import Any, AsyncIterator, Iterator

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

PARTY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
PARTY_CODE_LENGTH = 6
SOLANA_ADDRESS_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
SOLANA_DEVNET_RPC_URL = "https://api.devnet.solana.com"
LAMPORTS_PER_SOL = Decimal(1_000_000_000)
MAX_SQLITE_INTEGER = 2**63 - 1
QUOTE_LIFETIME = timedelta(minutes=5)


def database_path() -> str:
    return os.getenv("SPRAY_DATABASE_PATH") or os.path.join(os.path.dirname(__file__), "spray.db")


def utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


@contextmanager
def database_connection() -> Iterator[sqlite3.Connection]:
    path = database_path()
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    with database_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS parties (
                code TEXT PRIMARY KEY,
                celebrant_wallet TEXT NOT NULL,
                created_at TEXT NOT NULL,
                host_name TEXT,
                party_name TEXT,
                ended_at TEXT
            );
            CREATE INDEX IF NOT EXISTS parties_celebrant_wallet_created_at
                ON parties (celebrant_wallet, created_at DESC);
            CREATE TABLE IF NOT EXISTS guests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                party_code TEXT NOT NULL REFERENCES parties(code),
                display_name TEXT NOT NULL,
                joined_at TEXT NOT NULL,
                wallet_address TEXT
            );
            CREATE TABLE IF NOT EXISTS payment_quotes (
                quote_id TEXT PRIMARY KEY,
                party_code TEXT NOT NULL REFERENCES parties(code),
                display_name TEXT NOT NULL,
                payer_wallet TEXT NOT NULL,
                celebrant_wallet TEXT NOT NULL,
                amount_ngn INTEGER NOT NULL,
                rate_ngn_per_sol TEXT NOT NULL,
                amount_lamports INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS payments (
                signature TEXT PRIMARY KEY,
                quote_id TEXT NOT NULL UNIQUE REFERENCES payment_quotes(quote_id),
                status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected')),
                confirmed_at TEXT
            );
            """
        )
        party_columns = {row["name"] for row in connection.execute("PRAGMA table_info(parties)")}
        guest_columns = {row["name"] for row in connection.execute("PRAGMA table_info(guests)")}
        if "host_name" not in party_columns:
            connection.execute("ALTER TABLE parties ADD COLUMN host_name TEXT")
        if "party_name" not in party_columns:
            connection.execute("ALTER TABLE parties ADD COLUMN party_name TEXT")
        if "ended_at" not in party_columns:
            connection.execute("ALTER TABLE parties ADD COLUMN ended_at TEXT")
        if "wallet_address" not in guest_columns:
            connection.execute("ALTER TABLE guests ADD COLUMN wallet_address TEXT")


if os.getenv("DATABASE_URL"):
    from db import database_connection, initialize_database

@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    initialize_database()
    yield


app = FastAPI(title="Spray API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

COINGECKO_HOST = os.getenv("COINGECKO_HOST", "https://api.coingecko.com")
COINGECKO_API_KEY = os.getenv("COINGECKO_API_KEY")


class CreatePartyRequest(BaseModel):
    celebrant_wallet: str = Field(min_length=32, max_length=44)
    host_name: str | None = Field(default=None, min_length=1, max_length=40)
    party_name: str | None = Field(default=None, min_length=1, max_length=40)


class JoinPartyRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)
    wallet_address: str | None = Field(default=None, min_length=32, max_length=44)


class EndPartyRequest(BaseModel):
    celebrant_wallet: str = Field(min_length=32, max_length=44)


class CreatePaymentQuoteRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)
    payer_wallet: str = Field(min_length=32, max_length=44)
    amount_ngn: int = Field(ge=500, le=9_007_199_254_740_991)


class ConfirmPaymentRequest(BaseModel):
    quote_id: str = Field(min_length=1, max_length=64)
    signature: str = Field(min_length=64, max_length=88)


def coingecko_headers() -> dict[str, str]:
    if not COINGECKO_API_KEY:
        return {}
    return {
        "x-cg-pro-api-key": COINGECKO_API_KEY,
    }


def is_solana_address(value: str) -> bool:
    if not 32 <= len(value) <= 44 or any(character not in SOLANA_ADDRESS_ALPHABET for character in value):
        return False

    decoded_value = 0
    for character in value:
        decoded_value = decoded_value * 58 + SOLANA_ADDRESS_ALPHABET.index(character)

    leading_zero_bytes = len(value) - len(value.lstrip("1"))
    decoded_bytes = (decoded_value.bit_length() + 7) // 8
    return leading_zero_bytes + decoded_bytes == 32


def normalize_party_code(code: str) -> str:
    normalized = code.strip().upper()
    if len(normalized) != PARTY_CODE_LENGTH or any(character not in PARTY_CODE_ALPHABET for character in normalized):
        raise HTTPException(status_code=404, detail="Party not found")
    return normalized


def decode_base58(value: str) -> bytes:
    decoded_value = 0
    for character in value:
        if character not in SOLANA_ADDRESS_ALPHABET:
            raise ValueError("Invalid base58 value")
        decoded_value = decoded_value * 58 + SOLANA_ADDRESS_ALPHABET.index(character)

    leading_zero_bytes = len(value) - len(value.lstrip("1"))
    decoded_bytes = (decoded_value.bit_length() + 7) // 8
    return bytes(leading_zero_bytes) + decoded_value.to_bytes(decoded_bytes, "big")


def is_solana_signature(value: str) -> bool:
    try:
        return len(decode_base58(value)) == 64
    except ValueError:
        return False


def payment_quote_response(row: sqlite3.Row) -> dict[str, str | int]:
    return {
        "quote_id": row["quote_id"],
        "party_code": row["party_code"],
        "display_name": row["display_name"],
        "payer_wallet": row["payer_wallet"],
        "celebrant_wallet": row["celebrant_wallet"],
        "amount_ngn": row["amount_ngn"],
        "rate_ngn_per_sol": row["rate_ngn_per_sol"],
        "amount_lamports": str(row["amount_lamports"]),
        "sol_amount": f"{Decimal(row['amount_lamports']) / LAMPORTS_PER_SOL:.9f}",
        "expires_at": row["expires_at"],
    }


def party_response(row: sqlite3.Row) -> dict[str, str | None]:
    return {
        "code": row["code"],
        "celebrant_wallet": row["celebrant_wallet"],
        "created_at": row["created_at"],
        "host_name": row["host_name"],
        "party_name": row["party_name"],
        "ended_at": row["ended_at"],
    }


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/parties", status_code=201)
async def create_party(request: CreatePartyRequest) -> dict[str, str | None]:
    if not is_solana_address(request.celebrant_wallet):
        raise HTTPException(status_code=422, detail="Enter a valid Solana wallet address")

    host_name = request.host_name.strip() if request.host_name else None
    party_name = request.party_name.strip() if request.party_name else None
    if request.host_name is not None and not host_name:
        raise HTTPException(status_code=422, detail="Enter your name")
    if request.party_name is not None and not party_name:
        raise HTTPException(status_code=422, detail="Enter a party name")

    created_at = utc_timestamp()
    with database_connection() as connection:
        for _ in range(10):
            code = "".join(secrets.choice(PARTY_CODE_ALPHABET) for _ in range(PARTY_CODE_LENGTH))
            try:
                connection.execute(
                    """
                    INSERT INTO parties (code, celebrant_wallet, created_at, host_name, party_name)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (code, request.celebrant_wallet, created_at, host_name, party_name),
                )
                return {
                    "code": code,
                    "celebrant_wallet": request.celebrant_wallet,
                    "created_at": created_at,
                    "host_name": host_name,
                    "party_name": party_name,
                    "ended_at": None,
                }
            except sqlite3.IntegrityError:
                continue

    raise HTTPException(status_code=503, detail="Could not create a unique party code; try again")


@app.get("/api/parties/by-wallet/{wallet_address}")
async def get_latest_party(wallet_address: str) -> dict[str, str | None]:
    if not is_solana_address(wallet_address):
        raise HTTPException(status_code=422, detail="Enter a valid Solana wallet address")

    with database_connection() as connection:
        row = connection.execute(
            """
            SELECT code, celebrant_wallet, created_at, host_name, party_name, ended_at
            FROM parties
            WHERE celebrant_wallet = ? AND ended_at IS NULL
            ORDER BY created_at DESC, rowid DESC
            LIMIT 1
            """,
            (wallet_address,),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="No party found for this wallet")
    return party_response(row)


@app.get("/api/parties/{code}")
async def get_party(code: str) -> dict[str, str | None]:
    normalized_code = normalize_party_code(code)
    with database_connection() as connection:
        row = connection.execute(
            "SELECT code, celebrant_wallet, created_at, host_name, party_name, ended_at FROM parties WHERE code = ?",
            (normalized_code,),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Party not found")
    return party_response(row)


@app.get("/api/parties/{code}/leaderboard")
async def get_party_leaderboard(
    code: str,
    wallet: str | None = Query(default=None, min_length=32, max_length=44),
) -> dict[str, Any]:
    normalized_code = normalize_party_code(code)
    if wallet is not None and not is_solana_address(wallet):
        raise HTTPException(status_code=422, detail="Enter a valid guest wallet address")

    with database_connection() as connection:
        party = connection.execute("SELECT 1 FROM parties WHERE code = ?", (normalized_code,)).fetchone()
        if party is None:
            raise HTTPException(status_code=404, detail="Party not found")
        rows = connection.execute(
            """
            SELECT q.payer_wallet, MAX(q.display_name) AS display_name,
                SUM(q.amount_ngn) AS total_naira, COUNT(*) AS spray_count
            FROM payments p
            JOIN payment_quotes q ON q.quote_id = p.quote_id
            WHERE p.status = 'confirmed' AND q.party_code = ?
            GROUP BY q.payer_wallet
            """,
            (normalized_code,),
        ).fetchall()

    ranked_rows = sorted(rows, key=lambda row: (-row["total_naira"], row["payer_wallet"]))
    leaderboard = []
    wallet_rank = None
    wallet_total_naira = None
    total_sprayed_naira = 0

    for rank, row in enumerate(ranked_rows, start=1):
        row_total_naira = int(row["total_naira"])
        total_sprayed_naira += row_total_naira
        if wallet is not None and row["payer_wallet"] == wallet:
            wallet_rank = rank
            wallet_total_naira = row_total_naira
        if rank <= 10:
            display_name = row["display_name"]
            leaderboard.append(
                {
                    "rank": rank,
                    "display_name": display_name or f"{row['payer_wallet'][:6]}...{row['payer_wallet'][-6:]}",
                    "total_naira": row_total_naira,
                    "spray_count": int(row["spray_count"]),
                }
            )

    if wallet is not None and wallet_rank is None:
        wallet_total_naira = 0

    return {
        "leaderboard": leaderboard,
        "total_sprayed_naira": total_sprayed_naira,
        "wallet_rank": wallet_rank,
        "wallet_total_naira": wallet_total_naira,
    }


@app.post("/api/parties/{code}/end")
async def end_party(code: str, request: EndPartyRequest) -> dict[str, str | None]:
    normalized_code = normalize_party_code(code)
    if not is_solana_address(request.celebrant_wallet):
        raise HTTPException(status_code=422, detail="Enter a valid Solana wallet address")

    with database_connection() as connection:
        party = connection.execute(
            """
            SELECT code, celebrant_wallet, created_at, host_name, party_name, ended_at
            FROM parties
            WHERE code = ?
            """,
            (normalized_code,),
        ).fetchone()
        if party is None:
            raise HTTPException(status_code=404, detail="Party not found")
        if party["celebrant_wallet"] != request.celebrant_wallet:
            raise HTTPException(status_code=403, detail="Only the host can end this party")

        if party["ended_at"] is None:
            ended_at = utc_timestamp()
            connection.execute(
                "UPDATE parties SET ended_at = ? WHERE code = ? AND ended_at IS NULL",
                (ended_at, normalized_code),
            )
            party = connection.execute(
                """
                SELECT code, celebrant_wallet, created_at, host_name, party_name, ended_at
                FROM parties
                WHERE code = ?
                """,
                (normalized_code,),
            ).fetchone()

    return party_response(party)


@app.post("/api/parties/{code}/guests", status_code=201)
async def join_party(code: str, request: JoinPartyRequest) -> dict[str, str | None]:
    normalized_code = normalize_party_code(code)
    display_name = request.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=422, detail="Enter a display name")
    if request.wallet_address is not None and not is_solana_address(request.wallet_address):
        raise HTTPException(status_code=422, detail="Enter a valid guest wallet address")

    joined_at = utc_timestamp()
    with database_connection() as connection:
        party = connection.execute(
            "SELECT code, celebrant_wallet, host_name, party_name, ended_at FROM parties WHERE code = ?",
            (normalized_code,),
        ).fetchone()
        if party is None:
            raise HTTPException(status_code=404, detail="Party not found")
        if party["ended_at"] is not None:
            raise HTTPException(status_code=410, detail="This party has ended")

        connection.execute(
            "INSERT INTO guests (party_code, display_name, joined_at, wallet_address) VALUES (?, ?, ?, ?)",
            (normalized_code, display_name, joined_at, request.wallet_address),
        )

    return {
        "code": normalized_code,
        "celebrant_wallet": party["celebrant_wallet"],
        "host_name": party["host_name"],
        "party_name": party["party_name"],
        "display_name": display_name,
        "joined_at": joined_at,
    }


@app.get("/api/activity/{wallet_address}")
async def get_wallet_activity(
    wallet_address: str,
    limit: int | None = Query(default=None, ge=1, le=500),
) -> list[dict[str, Any]]:
    if not is_solana_address(wallet_address):
        raise HTTPException(status_code=422, detail="Enter a valid wallet address")

    with database_connection() as connection:
        sprays = connection.execute(
            """
            SELECT p.signature, p.confirmed_at, q.payer_wallet, q.amount_ngn,
                q.amount_lamports, party.code AS party_code, party.party_name
            FROM payments p
            JOIN payment_quotes q ON q.quote_id = p.quote_id
            JOIN parties party ON party.code = q.party_code
            WHERE p.status = 'confirmed'
                AND p.confirmed_at IS NOT NULL
                AND (q.payer_wallet = ? OR q.celebrant_wallet = ?)
            """,
            (wallet_address, wallet_address),
        ).fetchall()
        hosted_parties = connection.execute(
            """
            SELECT code AS party_code, party_name, created_at AS activity_at
            FROM parties
            WHERE celebrant_wallet = ?
            """,
            (wallet_address,),
        ).fetchall()
        joined_parties = connection.execute(
            """
            SELECT party.code AS party_code, party.party_name, guests.joined_at AS activity_at
            FROM guests
            JOIN parties party ON party.code = guests.party_code
            WHERE guests.wallet_address = ?
            """,
            (wallet_address,),
        ).fetchall()

    activity: list[dict[str, Any]] = []
    for row in sprays:
        activity.append(
            {
                "type": "spray_sent" if row["payer_wallet"] == wallet_address else "spray_received",
                "timestamp": row["confirmed_at"],
                "party_code": row["party_code"],
                "party_name": row["party_name"],
                "amount_ngn": row["amount_ngn"],
                "sol_amount": f"{Decimal(row['amount_lamports']) / LAMPORTS_PER_SOL:.9f}",
                "signature": row["signature"],
            }
        )
    for row in hosted_parties:
        activity.append(
            {
                "type": "party_hosted",
                "timestamp": row["activity_at"],
                "party_code": row["party_code"],
                "party_name": row["party_name"],
                "amount_ngn": None,
                "sol_amount": None,
                "signature": None,
            }
        )
    for row in joined_parties:
        activity.append(
            {
                "type": "party_joined",
                "timestamp": row["activity_at"],
                "party_code": row["party_code"],
                "party_name": row["party_name"],
                "amount_ngn": None,
                "sol_amount": None,
                "signature": None,
            }
        )

    activity.sort(key=lambda item: item["timestamp"], reverse=True)
    return activity if limit is None else activity[:limit]


@app.get("/api/coins/markets")
async def coin_markets(
    ids: str = Query(..., min_length=1, max_length=200),
    vs_currency: str = Query("usd", pattern="^[a-z]{3}$"),
) -> list[dict]:
    url = f"{COINGECKO_HOST}/api/v3/coins/markets"
    params = {
        "ids": ids,
        "vs_currency": vs_currency,
        "price_change_percentage": "24h",
        "per_page": "250",
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(url, params=params, headers=coingecko_headers())
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="CoinGecko request failed") from error

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="CoinGecko returned an upstream error")
    return response.json()


async def get_sol_ngn_rate() -> Decimal:
    url = f"{COINGECKO_HOST}/api/v3/simple/price"
    params = {"ids": "solana", "vs_currencies": "ngn", "include_last_updated_at": "true"}

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(url, params=params, headers=coingecko_headers())
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="CoinGecko request failed") from error

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="CoinGecko returned an upstream error")

    try:
        rate = Decimal(str(response.json()["solana"]["ngn"]))
    except (KeyError, TypeError, InvalidOperation, ValueError) as error:
        raise HTTPException(status_code=502, detail="CoinGecko returned an invalid SOL/NGN rate") from error

    if not rate.is_finite() or rate <= 0:
        raise HTTPException(status_code=502, detail="CoinGecko returned an invalid SOL/NGN rate")
    return rate


@app.get("/api/coins/sol-ngn-rate")
async def sol_ngn_rate() -> dict[str, str]:
    return {"rate_ngn_per_sol": str(await get_sol_ngn_rate())}


async def solana_devnet_rpc(method: str, params: list[Any]) -> Any:
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                SOLANA_DEVNET_RPC_URL,
                json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
            )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Solana devnet request failed") from error

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="Solana devnet returned an upstream error")

    try:
        payload = response.json()
    except ValueError as error:
        raise HTTPException(status_code=502, detail="Solana devnet returned an invalid response") from error

    if "error" in payload:
        raise HTTPException(status_code=502, detail="Solana devnet could not verify the transaction")
    return payload.get("result")


async def get_devnet_signature_status(signature: str) -> dict[str, Any] | None:
    result = await solana_devnet_rpc("getSignatureStatuses", [[signature], {"searchTransactionHistory": True}])
    if not isinstance(result, dict):
        raise HTTPException(status_code=502, detail="Solana devnet returned an invalid signature status")
    statuses = result.get("value")
    if not isinstance(statuses, list) or not statuses:
        raise HTTPException(status_code=502, detail="Solana devnet returned an invalid signature status")
    status = statuses[0]
    return status if isinstance(status, dict) else None


async def get_devnet_transaction(signature: str) -> dict[str, Any] | None:
    result = await solana_devnet_rpc(
        "getTransaction",
        [signature, {"commitment": "confirmed", "encoding": "jsonParsed", "maxSupportedTransactionVersion": 0}],
    )
    return result if isinstance(result, dict) else None


def transaction_has_expected_transfer(
    transaction: dict[str, Any],
    signature: str,
    payer_wallet: str,
    celebrant_wallet: str,
    amount_lamports: int,
) -> bool:
    transaction_data = transaction.get("transaction")
    if not isinstance(transaction_data, dict):
        return False

    signatures = transaction_data.get("signatures")
    message = transaction_data.get("message")
    if not isinstance(signatures, list) or not signatures or signatures[0] != signature or not isinstance(message, dict):
        return False

    account_keys = message.get("accountKeys")
    if not isinstance(account_keys, list):
        return False
    payer_is_signer = any(
        (account.get("pubkey") if isinstance(account, dict) else account) == payer_wallet
        and (not isinstance(account, dict) or account.get("signer") is True)
        for account in account_keys
    )
    if not payer_is_signer:
        return False

    meta = transaction.get("meta")
    if not isinstance(meta, dict) or meta.get("err") is not None:
        return False

    transfer_instructions: list[dict[str, Any]] = []
    instruction_groups = [message.get("instructions", [])]
    inner_instructions = meta.get("innerInstructions", [])
    if isinstance(inner_instructions, list):
        instruction_groups.extend(
            group.get("instructions", [])
            for group in inner_instructions
            if isinstance(group, dict) and isinstance(group.get("instructions"), list)
        )

    for group in instruction_groups:
        if not isinstance(group, list):
            return False
        for instruction in group:
            if not isinstance(instruction, dict):
                return False
            if instruction.get("program") == "system":
                parsed = instruction.get("parsed")
                if not isinstance(parsed, dict) or parsed.get("type") != "transfer":
                    return False
                info = parsed.get("info")
                if not isinstance(info, dict):
                    return False
                transfer_instructions.append(info)

    return (
        len(transfer_instructions) == 1
        and transfer_instructions[0].get("source") == payer_wallet
        and transfer_instructions[0].get("destination") == celebrant_wallet
        and transfer_instructions[0].get("lamports") == amount_lamports
    )


@app.post("/api/parties/{code}/payment-quotes", status_code=201)
async def create_payment_quote(code: str, request: CreatePaymentQuoteRequest) -> dict[str, str | int]:
    normalized_code = normalize_party_code(code)
    if not is_solana_address(request.payer_wallet):
        raise HTTPException(status_code=422, detail="Enter a valid guest wallet address")

    display_name = request.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=422, detail="Enter a display name")

    with database_connection() as connection:
        party = connection.execute(
            "SELECT celebrant_wallet, ended_at FROM parties WHERE code = ?",
            (normalized_code,),
        ).fetchone()
    if party is None:
        raise HTTPException(status_code=404, detail="Party not found")
    if party["ended_at"] is not None:
        raise HTTPException(status_code=410, detail="This party has ended")

    rate = await get_sol_ngn_rate()
    amount_lamports = int(
        ((Decimal(request.amount_ngn) / rate) * LAMPORTS_PER_SOL).to_integral_value(rounding=ROUND_CEILING)
    )
    if amount_lamports <= 0 or amount_lamports > MAX_SQLITE_INTEGER:
        raise HTTPException(status_code=422, detail="That amount is too large to quote")

    now = datetime.now(timezone.utc)
    created_at = now.isoformat(timespec="seconds").replace("+00:00", "Z")
    expires_at = (now + QUOTE_LIFETIME).isoformat(timespec="seconds").replace("+00:00", "Z")
    quote_id = secrets.token_urlsafe(18)
    with database_connection() as connection:
        connection.execute(
            """
            INSERT INTO payment_quotes (
                quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                quote_id,
                normalized_code,
                display_name,
                request.payer_wallet,
                party["celebrant_wallet"],
                request.amount_ngn,
                str(rate),
                amount_lamports,
                created_at,
                expires_at,
            ),
        )
        quote = connection.execute("SELECT * FROM payment_quotes WHERE quote_id = ?", (quote_id,)).fetchone()

    return payment_quote_response(quote)


@app.post("/api/payments/confirm")
async def confirm_payment(request: ConfirmPaymentRequest) -> dict[str, str]:
    if not is_solana_signature(request.signature):
        raise HTTPException(status_code=422, detail="Enter a valid Solana transaction signature")

    with database_connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        quote = connection.execute(
            "SELECT * FROM payment_quotes WHERE quote_id = ?",
            (request.quote_id,),
        ).fetchone()
        if quote is None:
            raise HTTPException(status_code=404, detail="Payment quote not found")

        payment = connection.execute(
            "SELECT signature, status FROM payments WHERE quote_id = ?",
            (request.quote_id,),
        ).fetchone()
        if payment is not None and payment["signature"] != request.signature:
            raise HTTPException(status_code=409, detail="This quote already has a different transaction")

        payment_for_signature = connection.execute(
            "SELECT quote_id, status FROM payments WHERE signature = ?",
            (request.signature,),
        ).fetchone()
        if payment_for_signature is not None and payment_for_signature["quote_id"] != request.quote_id:
            raise HTTPException(status_code=409, detail="This transaction has already been submitted")

        if payment is None:
            connection.execute(
                "INSERT INTO payments (signature, quote_id, status) VALUES (?, ?, 'pending')",
                (request.signature, request.quote_id),
            )
        elif payment["status"] == "confirmed":
            return {"status": "confirmed", "signature": request.signature}
        elif payment["status"] == "rejected":
            raise HTTPException(status_code=422, detail="This transaction was rejected; request a new quote")

    status = await get_devnet_signature_status(request.signature)
    if status is None:
        return {"status": "pending", "signature": request.signature}
    if status.get("err") is not None:
        with database_connection() as connection:
            connection.execute("UPDATE payments SET status = 'rejected' WHERE signature = ?", (request.signature,))
        raise HTTPException(status_code=422, detail="The Solana transaction failed")
    if status.get("confirmationStatus") not in {"confirmed", "finalized"}:
        return {"status": "pending", "signature": request.signature}

    transaction = await get_devnet_transaction(request.signature)
    if transaction is None:
        return {"status": "pending", "signature": request.signature}
    if not transaction_has_expected_transfer(
        transaction,
        request.signature,
        quote["payer_wallet"],
        quote["celebrant_wallet"],
        quote["amount_lamports"],
    ):
        with database_connection() as connection:
            connection.execute("UPDATE payments SET status = 'rejected' WHERE signature = ?", (request.signature,))
        raise HTTPException(
            status_code=422,
            detail="The confirmed transaction does not match this party, guest, and quoted amount",
        )

    confirmed_at = utc_timestamp()
    with database_connection() as connection:
        connection.execute(
            "UPDATE payments SET status = 'confirmed', confirmed_at = ? WHERE signature = ?",
            (confirmed_at, request.signature),
        )
    return {"status": "confirmed", "signature": request.signature}


@app.get("/api/parties/{code}/payments/latest")
async def get_latest_confirmed_payment(
    code: str,
    payer_wallet: str = Query(..., min_length=32, max_length=44),
) -> dict[str, Any]:
    normalized_code = normalize_party_code(code)
    if not is_solana_address(payer_wallet):
        raise HTTPException(status_code=422, detail="Enter a valid guest wallet address")

    with database_connection() as connection:
        payment = connection.execute(
            """
            SELECT q.*, p.signature, p.confirmed_at
            FROM payments p
            JOIN payment_quotes q ON q.quote_id = p.quote_id
            WHERE p.status = 'confirmed'
                AND q.party_code = ?
                AND q.payer_wallet = ?
            ORDER BY p.confirmed_at DESC
            LIMIT 1
            """,
            (normalized_code, payer_wallet),
        ).fetchone()

    if payment is None:
        raise HTTPException(status_code=404, detail="No confirmed payment found for this guest and party")
    return {
        "quote": payment_quote_response(payment),
        "signature": payment["signature"],
        "confirmed_at": payment["confirmed_at"],
    }


RATE_CACHE: dict[str, Any] = {"rate": None, "fetched_at": 0.0}
RATE_CACHE_SECONDS = 60


async def get_cached_sol_ngn_rate() -> Decimal | None:
    if RATE_CACHE["rate"] is not None and time.monotonic() - RATE_CACHE["fetched_at"] < RATE_CACHE_SECONDS:
        return RATE_CACHE["rate"]
    try:
        RATE_CACHE["rate"] = await get_sol_ngn_rate()
        RATE_CACHE["fetched_at"] = time.monotonic()
    except HTTPException:
        pass  # Gifts still show when CoinGecko is briefly unavailable.
    return RATE_CACHE["rate"]


@app.get("/api/parties/{code}/gifts")
async def get_party_gifts(code: str) -> list[dict[str, Any]]:
    normalized_code = normalize_party_code(code)
    with database_connection() as connection:
        rows = connection.execute(
            """
            SELECT q.display_name, q.amount_ngn, q.amount_lamports, p.signature, p.confirmed_at
            FROM payments p
            JOIN payment_quotes q ON q.quote_id = p.quote_id
            WHERE p.status = 'confirmed' AND q.party_code = ?
            ORDER BY p.confirmed_at, p.rowid
            """,
            (normalized_code,),
        ).fetchall()

    rate = await get_cached_sol_ngn_rate() if rows else None
    return [
        {
            "signature": row["signature"],
            "display_name": row["display_name"],
            "amount_ngn": row["amount_ngn"],
            "sol_amount": f"{Decimal(row['amount_lamports']) / LAMPORTS_PER_SOL:.9f}",
            "value_now_ngn": None if rate is None else int(Decimal(row["amount_lamports"]) / LAMPORTS_PER_SOL * rate),
            "confirmed_at": row["confirmed_at"],
        }
        for row in rows
    ]
