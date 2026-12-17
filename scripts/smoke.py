"""Read-only HTTP checks for a running Compose application."""

import argparse
from collections import Counter
from decimal import Decimal
import json
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def request(base, path, body=None, token=None, expected=200):
    headers = {"Content-Type": "application/json"} if body is not None else {}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = json.dumps(body).encode() if body is not None else None
    req = Request(base + path, data=data, headers=headers)
    try:
        response = urlopen(req, timeout=10)
    except HTTPError as error:
        response = error
    with response:
        status = response.code
        content = response.read()
        if status != expected:
            raise RuntimeError(f"{path}: expected HTTP {expected}, got {status}")
        kind = response.headers.get("Content-Type", "")
        return json.loads(content) if "json" in kind else content.decode("utf-8"), kind


def verify(base, expect_demo=False):
    for attempt in range(60):
        try:
            health, _ = request(base, "/api/health")
            if health == {"status": "ok"}:
                break
        except (URLError, RuntimeError, TimeoutError, OSError):
            if attempt == 59:
                raise
            time.sleep(1)
    html, kind = request(base, "/dashboard")
    assert "text/html" in kind and 'id="root"' in html
    assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
    assert assets
    for asset in assets:
        content, kind = request(base, asset)
        assert content and "text/html" not in kind
    request(base, "/assets/not-present.js", expected=404)
    request(base, "/api/orders", expected=401)
    request(base, "/api/not-present", expected=404)
    request(base, "/docs")
    schema, _ = request(base, "/openapi.json")
    assert "/api/orders" in schema["paths"]
    services, _ = request(base, "/api/services?limit=100")
    assert len(services) > 0
    tokens = {}
    password = os.environ.get("SMOKE_PASSWORD", "DemoAuto2026!")
    for role in ["admin", "advisor", "mechanic", "customer"]:
        result, _ = request(
            base,
            "/api/auth/login",
            {
                "email": role + "@example.com",
                "password": password,
            },
        )
        assert result["user"]["role"] == role
        tokens[role] = result["access_token"]
    request(base, "/api/admin/reports", token=tokens["customer"], expected=403)
    report, _ = request(base, "/api/admin/reports", token=tokens["admin"])
    parts, _ = request(base, "/api/staff/parts?limit=100", token=tokens["admin"])
    assert all(p["stock_quantity"] >= p["reserved_quantity"] >= 0 for p in parts)
    orders, _ = request(base, "/api/staff/orders?limit=100", token=tokens["admin"])
    if expect_demo:
        assert len(orders) >= 24 and len(services) >= 10 and len(parts) >= 12
        counts = Counter(o["status"] for o in orders)
        assert all(
            counts[s] > 0
            for s in [
                "requested",
                "new",
                "diagnosing",
                "awaiting_approval",
                "approved",
                "in_progress",
                "ready",
                "completed",
                "cancelled",
                "rejected",
            ]
        )
        assert report["completed_orders"] >= 8 and Decimal(report["revenue"]) > 0
        print("Order statuses:", dict(counts))
    print("HTTP checks passed: SPA, static files, API, Swagger, four roles, stock and reports.")
    print("Data:", len(orders), "orders;", len(parts), "parts;", len(services), "services.")
    print("Completed:", report["completed_orders"], "Revenue:", report["revenue"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8080")
    parser.add_argument("--expect-demo", action="store_true")
    args = parser.parse_args()
    verify(args.base_url.rstrip("/"), args.expect_demo)
