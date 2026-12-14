"""The health endpoint that Render and the deploy workflow poll."""


def test_health_reports_database_and_commit(api, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc1234")
    res = api.call("GET", "/api/health")
    assert res.status_code == 200
    assert res.get_json() == {"status": "ok", "database": "ok", "commit": "abc1234"}

