import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from decimal import Decimal
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

import main
from main import app


def encode_base58(value: bytes) -> str:
    alphabet = main.SOLANA_ADDRESS_ALPHABET
    number = int.from_bytes(value, "big")
    encoded = ""
    while number:
        number, remainder = divmod(number, 58)
        encoded = alphabet[remainder] + encoded
    leading_zero_bytes = len(value) - len(value.lstrip(b"\0"))
    return "1" * leading_zero_bytes + (encoded or ("" if leading_zero_bytes else "1"))


class PartyApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temporary_directory.name) / "spray-test.db"
        self.previous_database_path = os.environ.get("SPRAY_DATABASE_PATH")
        os.environ["SPRAY_DATABASE_PATH"] = str(self.database_path)
        main.RATE_CACHE.clear()
        main.CURRENCY_CACHE.update(currencies=None, fetched_at=0.0)

    def tearDown(self) -> None:
        if self.previous_database_path is None:
            os.environ.pop("SPRAY_DATABASE_PATH", None)
        else:
            os.environ["SPRAY_DATABASE_PATH"] = self.previous_database_path
        self.temporary_directory.cleanup()

    def test_create_join_and_read_party_after_restart(self) -> None:
        wallet = "11111111111111111111111111111111"
        with TestClient(app) as client:
            created = client.post(
                "/api/parties",
                json={"celebrant_wallet": wallet, "host_name": "  Ada  ", "party_name": "  Birthday bash  "},
            )
            self.assertEqual(created.status_code, 201)
            party = created.json()
            self.assertEqual(len(party["code"]), 6)
            self.assertEqual(party["celebrant_wallet"], wallet)
            self.assertEqual(party["host_name"], "Ada")
            self.assertEqual(party["party_name"], "Birthday bash")

            joined = client.post(
                f"/api/parties/{party['code'].lower()}/guests",
                json={"display_name": "  Ada  "},
            )
            self.assertEqual(joined.status_code, 201)
            self.assertEqual(joined.json()["display_name"], "Ada")
            self.assertEqual(joined.json()["celebrant_wallet"], wallet)
            self.assertEqual(joined.json()["host_name"], "Ada")
            self.assertEqual(joined.json()["party_name"], "Birthday bash")

            latest = client.get(f"/api/parties/by-wallet/{wallet}")
            self.assertEqual(latest.status_code, 200)
            self.assertEqual(latest.json()["code"], party["code"])

        with TestClient(app) as restarted_client:
            persisted_party = restarted_client.get(f"/api/parties/{party['code']}")
            self.assertEqual(persisted_party.status_code, 200)
            self.assertEqual(persisted_party.json()["celebrant_wallet"], wallet)
            self.assertEqual(persisted_party.json()["host_name"], "Ada")
            self.assertEqual(persisted_party.json()["party_name"], "Birthday bash")

        connection = sqlite3.connect(self.database_path)
        try:
            guest = connection.execute(
                "SELECT display_name FROM guests WHERE party_code = ?",
                (party["code"],),
            ).fetchone()
        finally:
            connection.close()
        self.assertEqual(guest, ("Ada",))

    def test_wallet_activity_includes_confirmed_sprays_and_party_membership(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        guest_wallet = encode_base58(bytes(range(33, 65)))
        payer_wallet = encode_base58(bytes(range(65, 97)))
        signature = encode_base58(bytes(range(97, 161)))

        with TestClient(app) as client:
            hosted = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet, "party_name": "Hosted party"},
            ).json()
            joined = client.post(
                "/api/parties",
                json={"celebrant_wallet": payer_wallet, "party_name": "Joined party"},
            ).json()
            join_response = client.post(
                f"/api/parties/{joined['code']}/guests",
                json={"display_name": "Guest", "wallet_address": guest_wallet},
            )
            self.assertEqual(join_response.status_code, 201)

            with (
                patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
            ):
                quote = client.post(
                    f"/api/parties/{hosted['code']}/payment-quotes",
                    json={"display_name": "Guest", "payer_wallet": guest_wallet, "amount_ngn": 5000},
                ).json()
            transaction = self.make_transaction(quote, signature, guest_wallet, host_wallet, 2_500_000)
            with (
                patch(
                    "main.get_devnet_signature_status",
                    new_callable=AsyncMock,
                    return_value={"confirmationStatus": "confirmed", "err": None},
                ),
                patch("main.get_devnet_transaction", new_callable=AsyncMock, return_value=transaction),
            ):
                confirmation = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": quote["quote_id"], "signature": signature},
                )

            guest_activity = client.get(f"/api/activity/{guest_wallet}")
            host_activity = client.get(f"/api/activity/{host_wallet}")
            limited_activity = client.get(f"/api/activity/{guest_wallet}", params={"limit": 1})

        self.assertEqual(confirmation.status_code, 200)
        self.assertEqual(
            {item["type"] for item in guest_activity.json()},
            {"spray_sent", "party_joined"},
        )
        self.assertEqual(guest_activity.json()[0]["type"], "spray_sent")
        self.assertEqual(guest_activity.json()[0]["party_name"], "Hosted party")
        self.assertEqual(guest_activity.json()[0]["signature"], signature)
        self.assertEqual(guest_activity.json()[0]["amount_ngn"], 5000)
        self.assertEqual(guest_activity.json()[1]["type"], "party_joined")
        self.assertEqual(host_activity.json()[0]["type"], "spray_received")
        self.assertEqual(host_activity.json()[1]["type"], "party_hosted")
        self.assertEqual(len(limited_activity.json()), 1)

    def test_leaderboard_aggregates_confirmed_sprays_and_includes_wallet_outside_top_ten(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        wallets = [encode_base58(bytes([value]) * 32) for value in range(2, 13)]

        with TestClient(app) as client:
            party = client.post("/api/parties", json={"celebrant_wallet": host_wallet}).json()
            with main.database_connection() as connection:
                for index, guest_wallet in enumerate(wallets):
                    for spray_index, amount in enumerate((500, 500) if index == 0 else (12_000 - index * 1_000,)):
                        quote_id = f"confirmed-{index}-{spray_index}"
                        connection.execute(
                            """
                            INSERT INTO payment_quotes (
                                quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                                amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                quote_id,
                                party["code"],
                                "" if index in (0, 1) else f"Guest {index}",
                                guest_wallet,
                                host_wallet,
                                amount,
                                "2000000",
                                1,
                                "2024-01-01T00:00:00Z",
                                "2024-01-01T00:05:00Z",
                            ),
                        )
                        connection.execute(
                            "INSERT INTO payments (signature, quote_id, status, confirmed_at) VALUES (?, ?, ?, ?)",
                            (f"confirmed-signature-{index}-{spray_index}", quote_id, "confirmed", "2024-01-01T00:01:00Z"),
                        )

                pending_quote_id = "pending-quote"
                connection.execute(
                    """
                    INSERT INTO payment_quotes (
                        quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                        amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        pending_quote_id,
                        party["code"],
                        "Pending guest",
                        wallets[0],
                        host_wallet,
                        100_000,
                        "2000000",
                        1,
                        "2024-01-01T00:00:00Z",
                        "2024-01-01T00:05:00Z",
                    ),
                )
                connection.execute(
                    "INSERT INTO payments (signature, quote_id, status) VALUES (?, ?, ?)",
                    ("pending-signature", pending_quote_id, "pending"),
                )

            response = client.get(
                f"/api/parties/{party['code']}/leaderboard",
                params={"wallet": wallets[0]},
            )
            without_wallet = client.get(f"/api/parties/{party['code']}/leaderboard")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload["leaderboard"]), 10)
        self.assertEqual(payload["leaderboard"][0]["rank"], 1)
        self.assertEqual(payload["leaderboard"][0]["display_name"], f"{wallets[1][:6]}...{wallets[1][-6:]}")
        self.assertEqual(payload["leaderboard"][0]["total_naira"], 11_000)
        self.assertEqual(payload["leaderboard"][0]["spray_count"], 1)
        self.assertEqual(payload["leaderboard"][1]["display_name"], "Guest 2")
        self.assertEqual(payload["total_sprayed_naira"], 66_000)
        self.assertEqual(payload["wallet_rank"], 11)
        self.assertEqual(payload["wallet_total_naira"], 1_000)
        self.assertNotIn(wallets[0], [row["display_name"] for row in payload["leaderboard"]])
        self.assertEqual(without_wallet.json()["wallet_rank"], None)
        self.assertEqual(without_wallet.json()["wallet_total_naira"], None)

    def test_leaderboard_returns_empty_state_and_rejects_invalid_wallet(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        with TestClient(app) as client:
            party = client.post("/api/parties", json={"celebrant_wallet": host_wallet}).json()
            empty = client.get(f"/api/parties/{party['code']}/leaderboard")
            unknown_party = client.get("/api/parties/234567/leaderboard")
            invalid_wallet = client.get(
                f"/api/parties/{party['code']}/leaderboard",
                params={"wallet": "not-a-wallet"},
            )

        self.assertEqual(empty.status_code, 200)
        self.assertEqual(empty.json()["leaderboard"], [])
        self.assertEqual(empty.json()["total_sprayed_naira"], 0)
        self.assertEqual(unknown_party.status_code, 404)
        self.assertEqual(invalid_wallet.status_code, 422)

    def test_party_sprays_returns_latest_twenty_confirmed_sprays(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet},
            ).json()
            with main.database_connection() as connection:
                for index in range(22):
                    quote_id = f"spray-quote-{index}"
                    signature = f"spray-signature-{index}"
                    connection.execute(
                        """
                        INSERT INTO payment_quotes (
                            quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                            amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            quote_id,
                            party["code"],
                            f"Guest {index}",
                            payer_wallet,
                            host_wallet,
                            500 + index,
                            "2000000",
                            1,
                            "2024-01-01T00:00:00Z",
                            "2024-01-01T00:05:00Z",
                        ),
                    )
                    connection.execute(
                        "INSERT INTO payments (signature, quote_id, status, confirmed_at) VALUES (?, ?, ?, ?)",
                        (signature, quote_id, "confirmed", f"2024-01-01T00:{index:02d}:00Z"),
                    )

                connection.execute(
                    """
                    INSERT INTO payment_quotes (
                        quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                        amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        "pending-spray",
                        party["code"],
                        "Pending Guest",
                        payer_wallet,
                        host_wallet,
                        100_000,
                        "2000000",
                        1,
                        "2024-01-01T00:00:00Z",
                        "2024-01-01T00:05:00Z",
                    ),
                )
                connection.execute(
                    "INSERT INTO payments (signature, quote_id, status) VALUES (?, ?, ?)",
                    ("pending-signature", "pending-spray", "pending"),
                )

            response = client.get(f"/api/parties/{party['code']}/sprays")

        self.assertEqual(response.status_code, 200)
        sprays = response.json()
        self.assertEqual(len(sprays), 20)
        self.assertEqual(sprays[0]["display_name"], "Guest 21")
        self.assertEqual(sprays[-1]["display_name"], "Guest 2")
        self.assertEqual(sprays[0]["amount_ngn"], 521)
        self.assertEqual(sprays[0]["confirmed_at"], "2024-01-01T00:21:00Z")
        self.assertEqual(
            sprays[0]["explorer_url"],
            "https://explorer.solana.com/tx/spray-signature-21?cluster=devnet",
        )
        self.assertNotIn("Pending Guest", [spray["display_name"] for spray in sprays])

    def test_tv_page_renders_party_and_reports_missing_or_ended_parties(self) -> None:
        host_wallet = "11111111111111111111111111111111"
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={
                    "celebrant_wallet": host_wallet,
                    "host_name": "Ada",
                    "party_name": "Birthday bash",
                },
            ).json()
            page = client.get(f"/tv/{party['code'].lower()}")
            missing = client.get("/tv/not-a-code")
            ended = client.post(
                f"/api/parties/{party['code']}/end",
                json={"celebrant_wallet": host_wallet},
            )
            ended_page = client.get(f"/tv/{party['code']}")

        self.assertEqual(page.status_code, 200)
        self.assertIn("text/html", page.headers["content-type"])
        self.assertIn("Birthday bash", page.text)
        self.assertIn("Hosted by Ada", page.text)
        self.assertIn("<svg", page.text)
        self.assertIn("/leaderboard", page.text)
        self.assertIn("/sprays", page.text)
        self.assertIn("window.setTimeout(poll, 5000)", page.text)
        self.assertEqual(missing.status_code, 404)
        self.assertIn("Party not found", missing.text)
        self.assertEqual(ended.status_code, 200)
        self.assertEqual(ended_page.status_code, 410)
        self.assertIn("Party ended", ended_page.text)

    def test_startup_migrates_existing_party_table(self) -> None:
        wallet = "11111111111111111111111111111111"
        connection = sqlite3.connect(self.database_path)
        try:
            connection.execute(
                """
                CREATE TABLE parties (
                    code TEXT PRIMARY KEY,
                    celebrant_wallet TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE guests (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    party_code TEXT NOT NULL REFERENCES parties(code),
                    display_name TEXT NOT NULL,
                    joined_at TEXT NOT NULL
                )
                """
            )
            connection.execute(
                "INSERT INTO parties (code, celebrant_wallet, created_at) VALUES (?, ?, ?)",
                ("234567", wallet, "2024-01-01T00:00:00Z"),
            )
            connection.execute(
                "INSERT INTO guests (party_code, display_name, joined_at) VALUES (?, ?, ?)",
                ("234567", "Ada", "2024-01-02T00:00:00Z"),
            )
            connection.commit()
        finally:
            connection.close()

        with TestClient(app) as client:
            response = client.get("/api/parties/234567")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["host_name"])
        self.assertIsNone(response.json()["party_name"])
        connection = sqlite3.connect(self.database_path)
        try:
            guest_columns = {row[1] for row in connection.execute("PRAGMA table_info(guests)")}
            guest = connection.execute("SELECT display_name FROM guests").fetchone()
        finally:
            connection.close()
        self.assertIn("wallet_address", guest_columns)
        self.assertEqual(guest, ("Ada",))

    def test_rejects_invalid_wallet_and_unknown_party(self) -> None:
        with TestClient(app) as client:
            invalid_wallet = client.post("/api/parties", json={"celebrant_wallet": "not-a-wallet"})
            self.assertEqual(invalid_wallet.status_code, 422)

            unknown_party = client.post(
                "/api/parties/234567/guests",
                json={"display_name": "Ada"},
            )
            self.assertEqual(unknown_party.status_code, 404)

    def test_rejects_blank_guest_name(self) -> None:
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": "11111111111111111111111111111111"},
            ).json()
            joined = client.post(
                f"/api/parties/{party['code']}/guests",
                json={"display_name": "   "},
            )
        self.assertEqual(joined.status_code, 422)

    def test_host_cannot_join_own_party(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet},
            ).json()
            joined = client.post(
                f"/api/parties/{party['code']}/guests",
                json={"display_name": "Host", "wallet_address": host_wallet},
            )

        self.assertEqual(joined.status_code, 403)
        self.assertEqual(joined.json()["detail"], "You're the host of this party")

    def test_ended_party_cannot_be_joined_or_quoted_and_is_not_latest(self) -> None:
        celebrant_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": celebrant_wallet},
            ).json()
            unauthorized_end = client.post(
                f"/api/parties/{party['code']}/end",
                json={"celebrant_wallet": payer_wallet},
            )
            ended = client.post(
                f"/api/parties/{party['code']}/end",
                json={"celebrant_wallet": celebrant_wallet},
            )
            party_details = client.get(f"/api/parties/{party['code']}")
            join = client.post(
                f"/api/parties/{party['code']}/guests",
                json={"display_name": "Ada"},
            )
            with patch("main.get_sol_ngn_rate", new_callable=AsyncMock) as get_rate:
                quote = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 500},
                )
            latest = client.get(f"/api/parties/by-wallet/{celebrant_wallet}")

        self.assertEqual(unauthorized_end.status_code, 403)
        self.assertEqual(ended.status_code, 200)
        self.assertIsNotNone(ended.json()["ended_at"])
        self.assertEqual(party_details.status_code, 200)
        self.assertEqual(party_details.json()["ended_at"], ended.json()["ended_at"])
        self.assertEqual(join.status_code, 410)
        self.assertEqual(quote.status_code, 410)
        get_rate.assert_not_awaited()
        self.assertEqual(latest.status_code, 404)

    def test_coingecko_uses_the_pro_api_key_header(self) -> None:
        with patch("main.COINGECKO_API_KEY", "test-key"):
            self.assertEqual(main.coingecko_headers(), {"x-cg-pro-api-key": "test-key"})

    def test_sol_ngn_rate_returns_the_current_coingecko_rate(self) -> None:
        with TestClient(app) as client:
            with patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("1234.56")):
                response = client.get("/api/coins/sol-ngn-rate")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"rate_ngn_per_sol": "1234.56"})

    def test_quote_uses_ngn_rate_and_rounds_up_to_lamports(self) -> None:
        celebrant_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            party = client.post("/api/parties", json={"celebrant_wallet": celebrant_wallet}).json()
            with (
                patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("3")),
                patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("1")),
            ):
                response = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": " Ada ", "payer_wallet": payer_wallet, "amount_ngn": 500},
                )

        self.assertEqual(response.status_code, 201)
        quote = response.json()
        self.assertEqual(quote["amount_lamports"], "166666666667")
        self.assertEqual(quote["sol_amount"], "166.666666667")
        self.assertEqual(quote["rate_ngn_per_sol"], "3")
        self.assertEqual(quote["display_name"], "Ada")
        self.assertEqual(quote["payer_wallet"], payer_wallet)
        self.assertEqual(quote["celebrant_wallet"], celebrant_wallet)

    def test_quote_requires_existing_party_and_valid_wallet(self) -> None:
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            missing_party = client.post(
                "/api/parties/234567/payment-quotes",
                json={
                    "display_name": "Ada",
                    "payer_wallet": payer_wallet,
                    "amount_ngn": 1000,
                },
            )
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": encode_base58(bytes(range(1, 33)))},
            ).json()
            invalid_wallet = client.post(
                f"/api/parties/{party['code']}/payment-quotes",
                json={"display_name": "Ada", "payer_wallet": "not-a-wallet", "amount_ngn": 1000},
            )
        self.assertEqual(missing_party.status_code, 404)
        self.assertEqual(invalid_wallet.status_code, 422)

    def test_quote_rejects_amount_below_minimum_spray(self) -> None:
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": encode_base58(bytes(range(1, 33)))},
            ).json()
            with (
                patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("2000")),
            ):
                response = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 499},
                )

        self.assertEqual(response.status_code, 422)

    def test_payment_confirmation_is_idempotent_and_survives_restart(self) -> None:
        celebrant_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        signature = "1" * 64

        with TestClient(app) as client:
            party = client.post("/api/parties", json={"celebrant_wallet": celebrant_wallet}).json()
            with (
                patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
            ):
                quote = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 5000},
                ).json()
                another_quote = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 5000},
                ).json()

            transaction = self.make_transaction(quote, signature, payer_wallet, celebrant_wallet, 2_500_000)
            with (
                patch(
                    "main.get_devnet_signature_status",
                    new_callable=AsyncMock,
                    return_value={"confirmationStatus": "confirmed", "err": None},
                ),
                patch("main.get_devnet_transaction", new_callable=AsyncMock, return_value=transaction),
            ):
                first = client.post("/api/payments/confirm", json={"quote_id": quote["quote_id"], "signature": signature})
                repeated = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": quote["quote_id"], "signature": signature},
                )
                reused_signature = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": another_quote["quote_id"], "signature": signature},
                )

            self.assertEqual(first.status_code, 200)
            self.assertEqual(first.json()["status"], "confirmed")
            self.assertEqual(repeated.status_code, 200)
            self.assertEqual(repeated.json()["status"], "confirmed")
            self.assertEqual(reused_signature.status_code, 409)

        with TestClient(app) as restarted_client:
            repeated_after_restart = restarted_client.post(
                "/api/payments/confirm",
                json={"quote_id": quote["quote_id"], "signature": signature},
            )
            latest_payment = restarted_client.get(
                f"/api/parties/{party['code']}/payments/latest",
                params={"payer_wallet": payer_wallet},
            )
            no_payment_for_other_guest = restarted_client.get(
                f"/api/parties/{party['code']}/payments/latest",
                params={"payer_wallet": celebrant_wallet},
            )
        self.assertEqual(repeated_after_restart.status_code, 200)
        self.assertEqual(repeated_after_restart.json()["status"], "confirmed")
        self.assertEqual(latest_payment.status_code, 200)
        self.assertEqual(latest_payment.json()["quote"]["quote_id"], quote["quote_id"])
        self.assertEqual(latest_payment.json()["signature"], signature)
        self.assertEqual(no_payment_for_other_guest.status_code, 404)

        connection = sqlite3.connect(self.database_path)
        try:
            payment_count = connection.execute(
                "SELECT COUNT(*) FROM payments WHERE status = 'confirmed'",
            ).fetchone()[0]
        finally:
            connection.close()
        self.assertEqual(payment_count, 1)

    def test_payment_confirmation_retries_a_pending_signature(self) -> None:
        celebrant_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        signature = "1" * 64

        with TestClient(app) as client:
            party = client.post("/api/parties", json={"celebrant_wallet": celebrant_wallet}).json()
            with (
                patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
            ):
                quote = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 5000},
                ).json()

            transaction = self.make_transaction(quote, signature, payer_wallet, celebrant_wallet, 2_500_000)
            with (
                patch(
                    "main.get_devnet_signature_status",
                    new_callable=AsyncMock,
                    side_effect=[
                        None,
                        {"confirmationStatus": "confirmed", "err": None},
                    ],
                ),
                patch("main.get_devnet_transaction", new_callable=AsyncMock, return_value=transaction),
            ):
                pending = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": quote["quote_id"], "signature": signature},
                )
                confirmed = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": quote["quote_id"], "signature": signature},
                )

        self.assertEqual(pending.status_code, 200)
        self.assertEqual(pending.json()["status"], "pending")
        self.assertEqual(confirmed.json()["status"], "confirmed")

    def test_rejects_wrong_recipient_amount_and_unsigned_payer(self) -> None:
        celebrant_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        other_wallet = encode_base58(bytes(range(65, 97)))

        for signature, destination, amount, signer in (
            ("1" * 64, other_wallet, 2_500_000, True),
            ("1" * 63 + "2", celebrant_wallet, 2_500_001, True),
            ("1" * 63 + "3", celebrant_wallet, 2_500_000, False),
        ):
            with self.subTest(destination=destination, amount=amount, signer=signer):
                with TestClient(app) as client:
                    party = client.post("/api/parties", json={"celebrant_wallet": celebrant_wallet}).json()
                    with (
                        patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                        patch("main.get_sol_rate", new_callable=AsyncMock, return_value=Decimal("2000000")),
                    ):
                        quote = client.post(
                            f"/api/parties/{party['code']}/payment-quotes",
                            json={"display_name": "Ada", "payer_wallet": payer_wallet, "amount_ngn": 5000},
                        ).json()

                    transaction = self.make_transaction(
                        quote, signature, payer_wallet, destination, amount, payer_is_signer=signer
                    )
                    with (
                        patch(
                            "main.get_devnet_signature_status",
                            new_callable=AsyncMock,
                            return_value={"confirmationStatus": "confirmed", "err": None},
                        ),
                        patch("main.get_devnet_transaction", new_callable=AsyncMock, return_value=transaction),
                    ):
                        response = client.post(
                            "/api/payments/confirm",
                            json={"quote_id": quote["quote_id"], "signature": signature},
                        )
                self.assertEqual(response.status_code, 422)

    def test_minimum_spray_amount_rounding(self) -> None:
        self.assertEqual(main.minimum_spray_amount("usd", Decimal("1000"), Decimal("100")), Decimal("10"))
        self.assertEqual(main.minimum_spray_amount("eur", Decimal("1001"), Decimal("100")), Decimal("11"))
        self.assertEqual(main.minimum_spray_amount("ghs", Decimal("100"), Decimal("100")), Decimal("1.00"))
        self.assertEqual(main.minimum_spray_amount("cad", Decimal("1001"), Decimal("1000")), Decimal("1.01"))
        self.assertEqual(main.minimum_spray_amount("jpy", Decimal("101"), Decimal("100")), Decimal("2"))

    def test_supported_currencies_filter_coin_gecko_to_fiat_and_cache(self) -> None:
        with patch(
            "main.fetch_coingecko_json",
            new_callable=AsyncMock,
            return_value=["usd", "ngn", "btc", "eur"],
        ) as fetch:
            with TestClient(app) as client:
                first = client.get("/api/currencies")
                second = client.get("/api/currencies")

        self.assertEqual(first.status_code, 200)
        self.assertEqual([currency["code"] for currency in first.json()], ["eur", "ngn", "usd"])
        self.assertEqual(next(row for row in first.json() if row["code"] == "ngn")["symbol"], "₦")
        self.assertEqual(first.json(), second.json())
        fetch.assert_awaited_once()
        self.assertGreaterEqual(len(main.FALLBACK_CURRENCIES), 40)
        self.assertTrue(
            {"ngn", "usd", "eur", "gbp", "ghs", "kes", "zar", "egp", "inr", "jpy", "cny",
             "cad", "aud", "brl", "mxn", "aed", "sar", "try", "pkr", "bdt", "idr", "php",
             "vnd", "krw", "thb"}.issubset(main.FIAT_CURRENCY_CODES)
        )

    def test_sol_rate_endpoint_returns_cached_rate_and_minimum(self) -> None:
        payload = {"solana": {"usd": 1000, "last_updated_at": time.time()}}
        with patch("main.fetch_coingecko_json", new_callable=AsyncMock, return_value=payload) as fetch:
            with TestClient(app) as client:
                response = client.get("/api/coins/sol-rate", params={"currency": "USD"})
                repeated = client.get("/api/coins/sol-rate", params={"currency": "usd"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["rate"], "1000")
        self.assertEqual(response.json()["min_amount"], 1)
        self.assertEqual(response.json()["min_amount_usd"], 1)
        self.assertEqual(response.json(), repeated.json())
        fetch.assert_awaited_once()

    def test_rate_uses_recent_stale_cache_but_rejects_cache_over_five_minutes(self) -> None:
        now = time.time()
        monotonic_now = time.monotonic()
        main.RATE_CACHE["usd"] = {
            "rate": Decimal("123"),
            "fetched_at": monotonic_now - 100,
            "fetched_at_wall": now - 100,
            "source_timestamp": now - 100,
        }
        with patch(
            "main.fetch_coingecko_json",
            new_callable=AsyncMock,
            side_effect=[
                main.HTTPException(status_code=502, detail="upstream unavailable"),
                main.HTTPException(status_code=502, detail="upstream unavailable"),
            ],
        ):
            with TestClient(app) as client:
                recent = client.get("/api/coins/sol-rate", params={"currency": "usd"})
                main.RATE_CACHE["usd"] = {
                    "rate": Decimal("123"),
                    "fetched_at": time.monotonic() - 301,
                    "fetched_at_wall": time.time() - 301,
                    "source_timestamp": time.time() - 301,
                }
                expired = client.get("/api/coins/sol-rate", params={"currency": "usd"})

        self.assertEqual(recent.status_code, 200)
        self.assertEqual(recent.json()["rate"], "123")
        self.assertEqual(expired.status_code, 503)
        self.assertIn("no rate is cached within 5 minutes", expired.json()["detail"])

    def test_currency_validation_for_party_and_quote(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        with TestClient(app) as client:
            invalid_party = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet, "currency": "btc"},
            )
            party = client.post("/api/parties", json={"celebrant_wallet": host_wallet}).json()
            invalid_quote = client.post(
                f"/api/parties/{party['code']}/payment-quotes",
                json={
                    "display_name": "Ada",
                    "payer_wallet": payer_wallet,
                    "fiat_amount": 10,
                    "currency": "btc",
                },
            )

        self.assertEqual(invalid_party.status_code, 422)
        self.assertEqual(invalid_quote.status_code, 422)

    def test_quote_in_other_currency_records_conversion_on_confirm(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        payer_wallet = encode_base58(bytes(range(33, 65)))
        signature = "1" * 64

        async def rate_for(currency: str) -> Decimal:
            return {"usd": Decimal("100"), "eur": Decimal("200")}[currency]

        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet, "currency": "EUR"},
            ).json()
            with patch("main.get_sol_rate", new_callable=AsyncMock, side_effect=rate_for):
                quote_response = client.post(
                    f"/api/parties/{party['code']}/payment-quotes",
                    json={
                        "display_name": "Ada",
                        "payer_wallet": payer_wallet,
                        "fiat_amount": 10,
                        "currency": "USD",
                    },
                )
            quote = quote_response.json()
            transaction = self.make_transaction(quote, signature, payer_wallet, host_wallet, 100_000_000)
            with (
                patch(
                    "main.get_devnet_signature_status",
                    new_callable=AsyncMock,
                    return_value={"confirmationStatus": "confirmed", "err": None},
                ),
                patch("main.get_devnet_transaction", new_callable=AsyncMock, return_value=transaction),
            ):
                confirmed = client.post(
                    "/api/payments/confirm",
                    json={"quote_id": quote["quote_id"], "signature": signature},
                )
            activity = client.get(f"/api/activity/{payer_wallet}")
            sprays = client.get(f"/api/parties/{party['code']}/sprays")
            with patch("main.get_sol_ngn_rate", new_callable=AsyncMock, return_value=Decimal("100")):
                gifts = client.get(f"/api/parties/{party['code']}/gifts")

        self.assertEqual(quote_response.status_code, 201)
        self.assertEqual(quote["currency"], "usd")
        self.assertEqual(quote["fiat_amount"], 10)
        self.assertEqual(quote["party_amount"], 20)
        self.assertEqual(confirmed.status_code, 200)
        self.assertEqual(activity.json()[0]["currency"], "usd")
        self.assertEqual(activity.json()[0]["currency_symbol"], "$")
        self.assertEqual(activity.json()[0]["fiat_amount"], 10)
        self.assertEqual(sprays.json()[0]["party_amount"], 20)
        self.assertEqual(sprays.json()[0]["currency"], "eur")
        self.assertEqual(gifts.json()[0]["fiat_amount"], 10)
        self.assertEqual(gifts.json()[0]["currency"], "usd")
        with main.database_connection() as connection:
            payment = connection.execute(
                "SELECT currency, fiat_amount, party_amount, rate_used FROM payments WHERE signature = ?",
                (signature,),
            ).fetchone()
        self.assertEqual(dict(payment), {
            "currency": "USD",
            "fiat_amount": "10",
            "party_amount": "20",
            "rate_used": "100",
        })

    def test_migration_backfills_currency_amounts_and_rate_for_old_rows(self) -> None:
        wallet = "11111111111111111111111111111111"
        connection = sqlite3.connect(self.database_path)
        try:
            connection.executescript(
                """
                CREATE TABLE parties (
                    code TEXT PRIMARY KEY, celebrant_wallet TEXT NOT NULL, created_at TEXT NOT NULL,
                    host_name TEXT, party_name TEXT, ended_at TEXT
                );
                CREATE TABLE guests (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL,
                    display_name TEXT NOT NULL, joined_at TEXT NOT NULL
                );
                CREATE TABLE payment_quotes (
                    quote_id TEXT PRIMARY KEY, party_code TEXT NOT NULL, display_name TEXT NOT NULL,
                    payer_wallet TEXT NOT NULL, celebrant_wallet TEXT NOT NULL, amount_ngn INTEGER NOT NULL,
                    rate_ngn_per_sol TEXT NOT NULL, amount_lamports INTEGER NOT NULL,
                    created_at TEXT NOT NULL, expires_at TEXT NOT NULL
                );
                CREATE TABLE payments (
                    signature TEXT PRIMARY KEY, quote_id TEXT NOT NULL UNIQUE,
                    status TEXT NOT NULL, confirmed_at TEXT
                );
                """
            )
            connection.execute(
                "INSERT INTO parties VALUES (?, ?, ?, NULL, NULL, NULL)",
                ("234567", wallet, "2024-01-01T00:00:00Z"),
            )
            connection.execute(
                """
                INSERT INTO payment_quotes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                ("old-quote", "234567", "Ada", wallet, wallet, 5000, "2000", 10,
                 "2024-01-01T00:00:00Z", "2024-01-01T00:05:00Z"),
            )
            connection.execute(
                "INSERT INTO payments VALUES (?, ?, ?, ?)",
                ("old-signature", "old-quote", "confirmed", "2024-01-01T00:01:00Z"),
            )
            connection.commit()
        finally:
            connection.close()

        with TestClient(app) as client:
            party = client.get("/api/parties/234567")
        self.assertEqual(party.status_code, 200)
        self.assertEqual(party.json()["currency"], "ngn")
        with main.database_connection() as connection:
            quote = connection.execute(
                "SELECT currency, fiat_amount, party_amount, rate_used FROM payment_quotes"
            ).fetchone()
            payment = connection.execute(
                "SELECT currency, fiat_amount, party_amount, rate_used FROM payments"
            ).fetchone()
        self.assertEqual(tuple(quote), ("NGN", "5000", "5000", "2000"))
        self.assertEqual(tuple(payment), ("NGN", "5000", "5000", "2000"))

    def test_leaderboard_ranks_using_party_currency_amounts(self) -> None:
        host_wallet = encode_base58(bytes(range(1, 33)))
        first_wallet = encode_base58(bytes(range(33, 65)))
        second_wallet = encode_base58(bytes(range(65, 97)))
        with TestClient(app) as client:
            party = client.post(
                "/api/parties",
                json={"celebrant_wallet": host_wallet, "currency": "USD"},
            ).json()
            with main.database_connection() as connection:
                for index, (wallet, name, fiat_amount, currency, party_amount) in enumerate(
                    (
                        (first_wallet, "Cross-currency leader", "100", "EUR", "110"),
                        (second_wallet, "Higher source amount", "120", "CAD", "90"),
                    )
                ):
                    quote_id = f"mixed-{index}"
                    connection.execute(
                        """
                        INSERT INTO payment_quotes (
                            quote_id, party_code, display_name, payer_wallet, celebrant_wallet,
                            amount_ngn, rate_ngn_per_sol, amount_lamports, created_at, expires_at,
                            currency, fiat_amount, party_amount, rate_used
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            quote_id, party["code"], name, wallet, host_wallet, int(Decimal(fiat_amount)),
                            "100", 1, "2024-01-01T00:00:00Z", "2024-01-01T00:05:00Z",
                            currency, fiat_amount, party_amount, "100",
                        ),
                    )
                    connection.execute(
                        "INSERT INTO payments (signature, quote_id, status) VALUES (?, ?, 'confirmed')",
                        (f"mixed-signature-{index}", quote_id),
                    )
            response = client.get(f"/api/parties/{party['code']}/leaderboard")

        payload = response.json()
        self.assertEqual(payload["currency"], "usd")
        self.assertEqual(payload["currency_symbol"], "$")
        self.assertEqual(payload["leaderboard"][0]["display_name"], "Cross-currency leader")
        self.assertEqual(payload["leaderboard"][0]["party_amount"], 110)
        self.assertEqual(payload["total_party_amount"], 200)

    @staticmethod
    def make_transaction(
        quote: dict[str, str | int],
        signature: str,
        payer_wallet: str,
        destination: str,
        amount: int,
        payer_is_signer: bool = True,
    ) -> dict:
        return {
            "transaction": {
                "signatures": [signature],
                "message": {
                    "accountKeys": [
                        {"pubkey": payer_wallet, "signer": payer_is_signer},
                        {"pubkey": destination, "signer": False},
                    ],
                    "instructions": [
                        {
                            "program": "system",
                            "parsed": {
                                "type": "transfer",
                                "info": {
                                    "source": payer_wallet,
                                    "destination": destination,
                                    "lamports": amount,
                                },
                            },
                        }
                    ],
                },
            },
            "meta": {"err": None, "innerInstructions": []},
            "slot": 1,
        }


if __name__ == "__main__":
    unittest.main()
