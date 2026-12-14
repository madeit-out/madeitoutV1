"""Fixtures for integration tests that run against a real MongoDB server.

Set TEST_MONGO_URI (for example mongodb://localhost:27017) to run them. CI
starts a MongoDB service container and sets it; without it they are skipped,
so `pytest` still works on a laptop with no database.
"""

import os
import uuid

import pytest
from pymongo import MongoClient

MONGO_URI = os.getenv("TEST_MONGO_URI")


def pytest_collection_modifyitems(config, items):
    for item in items:
        if "/integration/" in str(item.fspath):
            item.add_marker(pytest.mark.integration)
            if not MONGO_URI:
                item.add_marker(pytest.mark.skip(reason="TEST_MONGO_URI is not set"))


@pytest.fixture(scope="session")
def mongo_client():
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000, tz_aware=False)
    client.admin.command("ping")  # fail fast with a clear error if Mongo is down
    yield client
    client.close()


@pytest.fixture()
def db(app, mongo_client, monkeypatch):
    """A fresh, uniquely named database per test, dropped afterwards."""
    name = f"made_it_out_test_{uuid.uuid4().hex[:12]}"
    database = mongo_client[name]
    monkeypatch.setattr(app, "db", database)
    yield database
    mongo_client.drop_database(name)


@pytest.fixture()
def api(client, db):
    """Small helper around the test client that remembers a bearer token."""
    return Api(client)


class Api:
    def __init__(self, client):
        self.client = client

    def register(self, username, email=None, password="correct-horse-battery"):
        email = email or f"{username}@example.com"
        res = self.client.post(
            "/api/auth/register",
            json={"username": username, "email": email, "password": password},
        )
        assert res.status_code == 201, res.get_json()
        body = res.get_json()
        return body["access_token"], body["user"]

    def call(self, method, path, token=None, **kwargs):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return self.client.open(path, method=method, headers=headers, **kwargs)
