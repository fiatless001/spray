import os
import sqlite3
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from main import app


class PartyApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temporary_directory.name) / "spray-test.db"
        self.previous_database_path = os.environ.get("SPRAY_DATABASE_PATH")
        os.environ["SPRAY_DATABASE_PATH"] = str(self.database_path)

    def tearDown(self) -> None:
        if self.previous_database_path is None:
            os.environ.pop("SPRAY_DATABASE_PATH", None)
        else:
            os.environ["SPRAY_DATABASE_PATH"] = self.previous_database_path
        self.temporary_directory.cleanup()

    def test_create_join_and_read_party_after_restart(self) -> None:
        wallet = "11111111111111111111111111111111"
        with TestClient(app) as client:
            created = client.post("/api/parties", json={"celebrant_wallet": wallet})
            self.assertEqual(created.status_code, 201)
            party = created.json()
            self.assertEqual(len(party["code"]), 6)
            self.assertEqual(party["celebrant_wallet"], wallet)

            joined = client.post(
                f"/api/parties/{party['code'].lower()}/guests",
                json={"display_name": "  Ada  "},
            )
            self.assertEqual(joined.status_code, 201)
            self.assertEqual(joined.json()["display_name"], "Ada")
            self.assertEqual(joined.json()["celebrant_wallet"], wallet)

            latest = client.get(f"/api/parties/by-wallet/{wallet}")
            self.assertEqual(latest.status_code, 200)
            self.assertEqual(latest.json()["code"], party["code"])

        with TestClient(app) as restarted_client:
            persisted_party = restarted_client.get(f"/api/parties/{party['code']}")
            self.assertEqual(persisted_party.status_code, 200)
            self.assertEqual(persisted_party.json()["celebrant_wallet"], wallet)

        connection = sqlite3.connect(self.database_path)
        try:
            guest = connection.execute(
                "SELECT display_name FROM guests WHERE party_code = ?",
                (party["code"],),
            ).fetchone()
        finally:
            connection.close()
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


if __name__ == "__main__":
    unittest.main()
