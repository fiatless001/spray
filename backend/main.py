import os

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Long Tail Alerts CoinGecko Proxy")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

COINGECKO_HOST = os.getenv("COINGECKO_HOST", "https://api.coingecko.com")
COINGECKO_API_KEY = os.getenv("COINGECKO_API_KEY")


def coingecko_headers() -> dict[str, str]:
    if not COINGECKO_API_KEY:
        return {}
    return {
        "x-cg-demo-api-key": COINGECKO_API_KEY,
    }


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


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
