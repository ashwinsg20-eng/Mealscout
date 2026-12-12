#!/usr/bin/env python3
"""Generate documentation/api/openapi.json and a Postman collection from backend/src/routes/index.js,
so the docs never drift from the real routes. Run: python scripts/docs/generate_api_docs.py"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
src = (ROOT / "backend/src/routes/index.js").read_text()
routes = re.findall(r"r\.(get|post|put|delete)\('([^']+)'(.*?)\);\n", src)

SUMMARY = {
    "/foods/search": "Unified location-based food search (keyword + fuzzy + semantic), filters, sorting, pagination",
    "/compare": "Compare one dish across all platforms: final bills, best coupons, ranking, badges, explanation, alternatives",
    "/compare/cart": "Smart cart: single-platform totals and optimal multi-platform split",
    "/coupons/optimize": "Find Best Coupon for one listing (server-side recomputation)",
    "/deals": "Nearby deals by budget / category / diet / free delivery / fast / rating",
    "/recommendations": "Content-based recommendations (personalised when signed in)",
    "/prices/history": "Price observations, stats and Deal Intelligence for a listing",
    "/foods/resolve-url": "Parse (never fetch) a supported platform link into a search",
    "/ai/chat": "AI assistant: NL -> validated parameters -> allowlisted functions -> grounded reply",
    "/admin/import": "Admin CSV/JSON import (dryRun=true for preview & validation)",
    "/admin/observations/simulate": "DEMO ONLY: record a labelled simulated price observation",
}
paths = {}
items_by_tag = {}
for method, path, rest in routes:
    tag = path.strip("/").split("/")[0]
    auth = "admin" if "...A" in rest else ("user" if "requireAuth" in rest else "public")
    oapath = "/api" + re.sub(r":(\w+)", r"{\1}", path)
    op = {
        "tags": [tag],
        "summary": SUMMARY.get(path, f"{method.upper()} {path}"),
        "x-access": auth,
        "responses": {
            "200": {"description": "OK"},
            "400": {"$ref": "#/components/responses/Error"},
            **({"401": {"$ref": "#/components/responses/Error"}} if auth != "public" else {}),
            **({"403": {"$ref": "#/components/responses/Error"}} if auth == "admin" or method != "get" else {}),
            "429": {"$ref": "#/components/responses/Error"},
        },
    }
    if auth != "public":
        op["security"] = [{"cookieAuth": [], "csrf": []}] if method != "get" else [{"cookieAuth": []}]
    params = re.findall(r"\{(\w+)\}", oapath)
    if params:
        op["parameters"] = [{"name": p, "in": "path", "required": True, "schema": {"type": "string"}} for p in params]
    if method in ("post", "put") and "upload.single" not in rest:
        op["requestBody"] = {"content": {"application/json": {"schema": {"type": "object"}}}, "description": "Validated with Zod - see backend/src/validators/schemas.js"}
    if "upload.single" in rest:
        op["requestBody"] = {"content": {"multipart/form-data": {"schema": {"type": "object", "properties": {"file": {"type": "string", "format": "binary"}}}}}}
    paths.setdefault(oapath, {})[method] = op
    items_by_tag.setdefault(tag, []).append((method, path, auth))

openapi = {
    "openapi": "3.0.3",
    "info": {"title": "MealScout API", "version": "0.1.0", "description": "Internal MealScout REST API (not platform endpoints). Auth uses HTTP-only cookies (ms_at access JWT, ms_rt refresh). Cookie-authenticated writes must send X-CSRF-Token equal to the ms_csrf cookie (GET /api/auth/csrf). Money is integer paise. Errors: {error:{code,message,details?}}."},
    "servers": [{"url": "http://localhost:5000"}],
    "components": {
        "securitySchemes": {"cookieAuth": {"type": "apiKey", "in": "cookie", "name": "ms_at"}, "csrf": {"type": "apiKey", "in": "header", "name": "X-CSRF-Token"}},
        "responses": {"Error": {"description": "Error", "content": {"application/json": {"schema": {"type": "object", "properties": {"error": {"type": "object", "properties": {"code": {"type": "string"}, "message": {"type": "string"}, "details": {"type": "array", "items": {"type": "object"}}}}}}}}}},
    },
    "paths": paths,
}
out = ROOT / "documentation/api"
out.mkdir(parents=True, exist_ok=True)
(out / "openapi.json").write_text(json.dumps(openapi, indent=2))

EXAMPLES = {
    "/compare": {"dishId": "D001", "location": {"locality": "Nerul"}, "quantity": 1, "mode": "best"},
    "/compare/cart": {"items": [{"dishId": "D001", "restaurantId": "R0001", "quantity": 2}], "location": {"locality": "Vashi"}},
    "/auth/register": {"name": "Asha", "email": "asha@example.com", "password": "Tandoori-Night-42", "acceptTerms": True},
    "/auth/login": {"email": "asha@example.com", "password": "Tandoori-Night-42", "remember": True},
    "/ai/chat": {"message": "Dinner for two under 500 near Vashi"},
    "/location/geocode": {"query": "Nerul"},
    "/foods/resolve-url": {"url": "https://www.swiggy.com/restaurants/biryani-bay-vashi"},
}
QUERY = {"/foods/search": "q=chicken%20biryani&locality=Nerul", "/deals": "locality=Vashi&budget=200", "/restaurants/nearby": "locality=Vashi"}
collection = {
    "info": {"name": "MealScout API", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json", "description": "Run 'Auth > GET /auth/csrf' first; Postman keeps cookies. Set header X-CSRF-Token to the ms_csrf cookie value for writes when signed in."},
    "variable": [{"key": "base", "value": "http://localhost:5000/api"}],
    "item": [],
}
for tag, its in items_by_tag.items():
    folder = {"name": tag, "item": []}
    for method, path, auth in its:
        url = "{{base}}" + re.sub(r":(\w+)", r"{{\1}}", path) + (("?" + QUERY[path]) if path in QUERY else "")
        req = {"method": method.upper(), "url": url, "header": [{"key": "Content-Type", "value": "application/json"}, {"key": "X-CSRF-Token", "value": "{{csrf}}"}]}
        if method in ("post", "put"):
            req["body"] = {"mode": "raw", "raw": json.dumps(EXAMPLES.get(path, {}), indent=2)}
        folder["item"].append({"name": f"{method.upper()} {path} [{auth}]", "request": req})
    collection["item"].append(folder)
(out / "MealScout.postman_collection.json").write_text(json.dumps(collection, indent=2))
print(f"{len(routes)} routes documented")
