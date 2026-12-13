import os
import secrets
import sqlite3
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from typing import AsyncIterator, Iterator

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

PARTY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
PARTY_CODE_LENGTH = 6
SOLANA_ADDRESS_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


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
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS parties_celebrant_wallet_created_at
                ON parties (celebrant_wallet, created_at DESC);
            CREATE TABLE IF NOT EXISTS guests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                party_code TEXT NOT NULL REFERENCES parties(code),
                display_name TEXT NOT NULL,
                joined_at TEXT NOT NULL
            );
            """
        )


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


class JoinPartyRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)


def coingecko_headers() -> dict[str, str]:
    if not COINGECKO_API_KEY:
        return {}
    return {
        "x-cg-demo-api-key": COINGECKO_API_KEY,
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


def party_response(row: sqlite3.Row) -> dict[str, str]:
    return {
        "code": row["code"],
        "celebrant_wallet": row["celebrant_wallet"],
        "created_at": row["created_at"],
    }


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/parties", status_code=201)
async def create_party(request: CreatePartyRequest) -> dict[str, str]:
    if not is_solana_address(request.celebrant_wallet):
        raise HTTPException(status_code=422, detail="Enter a valid Solana wallet address")

    created_at = utc_timestamp()
    with database_connection() as connection:
        for _ in range(10):
            code = "".join(secrets.choice(PARTY_CODE_ALPHABET) for _ in range(PARTY_CODE_LENGTH))
            try:
                connection.execute(
                    "INSERT INTO parties (code, celebrant_wallet, created_at) VALUES (?, ?, ?)",
                    (code, request.celebrant_wallet, created_at),
                )
                return {"code": code, "celebrant_wallet": request.celebrant_wallet, "created_at": created_at}
            except sqlite3.IntegrityError:
                continue

    raise HTTPException(status_code=503, detail="Could not create a unique party code; try again")


@app.get("/api/parties/by-wallet/{wallet_address}")
async def get_latest_party(wallet_address: str) -> dict[str, str]:
    if not is_solana_address(wallet_address):
        raise HTTPException(status_code=422, detail="Enter a valid Solana wallet address")

    with database_connection() as connection:
        row = connection.execute(
            """
            SELECT code, celebrant_wallet, created_at
            FROM parties
            WHERE celebrant_wallet = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT 1
            """,
            (wallet_address,),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="No party found for this wallet")
    return party_response(row)


@app.get("/api/parties/{code}")
async def get_party(code: str) -> dict[str, str]:
    normalized_code = normalize_party_code(code)
    with database_connection() as connection:
        row = connection.execute(
            "SELECT code, celebrant_wallet, created_at FROM parties WHERE code = ?",
            (normalized_code,),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Party not found")
    return party_response(row)


@app.post("/api/parties/{code}/guests", status_code=201)
async def join_party(code: str, request: JoinPartyRequest) -> dict[str, str]:
    normalized_code = normalize_party_code(code)
    display_name = request.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=422, detail="Enter a display name")

    joined_at = utc_timestamp()
    with database_connection() as connection:
        party = connection.execute(
            "SELECT code, celebrant_wallet FROM parties WHERE code = ?",
            (normalized_code,),
        ).fetchone()
        if party is None:
            raise HTTPException(status_code=404, detail="Party not found")

        connection.execute(
            "INSERT INTO guests (party_code, display_name, joined_at) VALUES (?, ?, ?)",
            (normalized_code, display_name, joined_at),
        )

    return {
        "code": normalized_code,
        "celebrant_wallet": party["celebrant_wallet"],
        "display_name": display_name,
        "joined_at": joined_at,
    }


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
