"""Cadastro de sites, categorias, favoritos e conjuntos de sites com persistencia SQLite e JSON."""

import json
import os
from urllib.parse import urlparse
import uuid

from .database import get_db, new_id, utc_now
from .logger import get_logger
from .paths import sites_path

log = get_logger("sites")

DEFAULT_SITES = [
    ("Google", "https://www.google.com", "cat_geral", True),
    ("YouTube", "https://www.youtube.com", "cat_streaming", False),
    ("Facebook", "https://www.facebook.com", "cat_social", False),
    ("Instagram", "https://www.instagram.com", "cat_social", False),
    ("TikTok", "https://www.tiktok.com", "cat_social", False),
    ("WhatsApp", "https://web.whatsapp.com", "cat_social", True),
    ("Gmail", "https://mail.google.com", "cat_email", True),
    ("X", "https://x.com", "cat_social", False),
    ("LinkedIn", "https://www.linkedin.com", "cat_trabalho", False),
]


class SiteError(Exception):
    """URL, nome ou categoria invalida."""


def normalize_url(value):
    url = (value or "").strip()
    if not url:
        raise SiteError("Informe a URL do site.")
    if any(ch.isspace() for ch in url):
        raise SiteError("A URL nao pode conter espacos.")
    if not url.lower().startswith(("http://", "https://")):
        url = "https://" + url
    parsed = urlparse(url)
    host = parsed.netloc or ""
    if not host or "." not in host or parsed.scheme not in ("http", "https"):
        raise SiteError("URL invalida. Use algo como https://www.exemplo.com")
    return url


def _sync_sites_json(sites):
    path = sites_path()
    try:
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(sites, handle, indent=2, ensure_ascii=False)
        return True
    except OSError as exc:
        log.error("Falha ao salvar sites.json: %s", exc)
        return False


def _ensure_seeded(db):
    with db.connect() as conn:
        count = conn.execute("SELECT COUNT(*) AS c FROM sites").fetchone()["c"]
        if count > 0:
            return
        now = utc_now()
        # Migra sites.json antigo se existir
        json_path = sites_path()
        loaded = []
        if os.path.isfile(json_path):
            try:
                with open(json_path, "r", encoding="utf-8") as handle:
                    raw = json.load(handle)
                if isinstance(raw, list):
                    for item in raw:
                        if isinstance(item, dict) and item.get("url"):
                            loaded.append(
                                (
                                    item.get("id") or uuid.uuid4().hex[:10],
                                    (item.get("name") or item["url"]).strip(),
                                    item["url"].strip(),
                                    item.get("category_id") or "cat_geral",
                                    1 if item.get("is_favorite") else 0,
                                )
                            )
            except Exception:
                loaded = []

        if not loaded:
            for name, url, cat_id, fav in DEFAULT_SITES:
                loaded.append((uuid.uuid4().hex[:10], name, url, cat_id, 1 if fav else 0))

        for order, (sid, name, url, cat_id, fav) in enumerate(loaded):
            conn.execute(
                """
                INSERT OR IGNORE INTO sites(id, name, url, category_id, is_favorite, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (sid, name, url, cat_id, fav, order, now, now),
            )


def load_sites(category_id=None, favorites_only=False, db=None, custom_order=False):
    database = db or get_db()
    _ensure_seeded(database)
    query = """
        SELECT s.*, COALESCE(c.name, 'Geral') AS category_name, COALESCE(c.color, '#2F6FEB') AS category_color
        FROM sites s
        LEFT JOIN site_categories c ON c.id = s.category_id
        WHERE 1=1
    """
    params = []
    if category_id and category_id != "all":
        query += " AND s.category_id = ?"
        params.append(category_id)
    if favorites_only:
        query += " AND s.is_favorite = 1"
    if custom_order:
        query += " ORDER BY s.sort_order ASC, s.name ASC"
    else:
        query += " ORDER BY s.is_favorite DESC, s.sort_order ASC, s.name ASC"

    with database.connect() as conn:
        rows = conn.execute(query, params).fetchall()
        sites = [
            {
                "id": r["id"],
                "name": r["name"],
                "url": r["url"],
                "category_id": r["category_id"] or "cat_geral",
                "category_name": r["category_name"],
                "category_color": r["category_color"],
                "is_favorite": bool(r["is_favorite"]),
                "sort_order": r["sort_order"],
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]
    if not category_id and not favorites_only and not custom_order and db is None:
        _sync_sites_json(sites)
    return sites


def save_sites(sites, db=None):
    database = db or get_db()
    now = utc_now()
    with database.connect() as conn:
        conn.execute("DELETE FROM sites")
        for idx, item in enumerate(sites):
            conn.execute(
                """
                INSERT INTO sites(id, name, url, category_id, is_favorite, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item.get("id") or uuid.uuid4().hex[:10],
                    item.get("name") or item.get("url"),
                    item.get("url"),
                    item.get("category_id") or "cat_geral",
                    1 if item.get("is_favorite") else 0,
                    idx,
                    item.get("created_at") or now,
                    now,
                ),
            )
    if db is None:
        _sync_sites_json(sites)
    return True


def add_site(name, url, category_id="cat_geral", is_favorite=False, db=None):
    name = (name or "").strip()
    if not name:
        raise SiteError("Informe um nome para o site.")
    clean_url = normalize_url(url)
    database = db or get_db()
    _ensure_seeded(database)
    now = utc_now()
    with database.connect() as conn:
        row = conn.execute("SELECT COALESCE(MAX(sort_order), -1) AS m FROM sites").fetchone()
        next_order = int(row["m"]) + 1 if row else 0
        site = {
            "id": uuid.uuid4().hex[:10],
            "name": name,
            "url": clean_url,
            "category_id": category_id or "cat_geral",
            "is_favorite": bool(is_favorite),
            "sort_order": next_order,
            "created_at": now,
            "updated_at": now,
        }
        conn.execute(
            """
            INSERT INTO sites(id, name, url, category_id, is_favorite, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                site["id"],
                site["name"],
                site["url"],
                site["category_id"],
                1 if site["is_favorite"] else 0,
                site["sort_order"],
                now,
                now,
            ),
        )
    database.enqueue_sync("sites", site["id"], "upsert", site)
    if db is None:
        _sync_sites_json(load_sites(db=database))
    log.info("Site adicionado: %s (%s)", site["name"], site["url"])
    return site


def update_site(site_id, name, url, category_id=None, is_favorite=None, db=None):
    name = (name or "").strip()
    if not name:
        raise SiteError("Informe um nome para o site.")
    clean_url = normalize_url(url)
    database = db or get_db()
    now = utc_now()
    with database.connect() as conn:
        existing = conn.execute("SELECT * FROM sites WHERE id = ?", (site_id,)).fetchone()
        if not existing:
            raise SiteError("Site nao encontrado.")
        cat = category_id if category_id is not None else existing["category_id"]
        fav = (1 if is_favorite else 0) if is_favorite is not None else existing["is_favorite"]
        conn.execute(
            "UPDATE sites SET name = ?, url = ?, category_id = ?, is_favorite = ?, updated_at = ? WHERE id = ?",
            (name, clean_url, cat, fav, now, site_id),
        )
        updated = dict(conn.execute("SELECT * FROM sites WHERE id = ?", (site_id,)).fetchone())
    database.enqueue_sync("sites", site_id, "upsert", updated)
    if db is None:
        _sync_sites_json(load_sites(db=database))
    log.info("Site atualizado: %s", name)
    return updated


def reorder_sites(ordered_site_ids, db=None):
    """Reordena a sequencia oficial dos sites (ordem das abas no navegador)."""
    database = db or get_db()
    _ensure_seeded(database)
    now = utc_now()
    ordered = [str(sid) for sid in (ordered_site_ids or []) if sid]
    with database.connect() as conn:
        existing_rows = conn.execute(
            "SELECT id FROM sites ORDER BY sort_order ASC, name ASC"
        ).fetchall()
        existing_ids = [r["id"] for r in existing_rows]
        seen = set()
        final_order = []
        for sid in ordered:
            if sid in existing_ids and sid not in seen:
                final_order.append(sid)
                seen.add(sid)
        for sid in existing_ids:
            if sid not in seen:
                final_order.append(sid)
                seen.add(sid)
        for idx, sid in enumerate(final_order):
            conn.execute(
                "UPDATE sites SET sort_order = ?, updated_at = ? WHERE id = ?",
                (idx, now, sid),
            )
    sites = load_sites(db=database, custom_order=True)
    if db is None:
        _sync_sites_json(sites)
    return sites


def resolve_urls_for_ids(site_ids, db=None):
    """Resolve uma lista ordenada de site_ids para URLs validas, mantendo a ordem exata."""
    sites = load_sites(db=db, custom_order=True)
    by_id = {s["id"]: s for s in sites}
    urls = []
    seen = set()
    for sid in (site_ids or []):
        site = by_id.get(sid)
        if not site:
            continue
        url = normalize_url(site["url"])
        if url not in seen:
            seen.add(url)
            urls.append(url)
    return urls


def toggle_site_favorite(site_id, db=None):
    database = db or get_db()
    now = utc_now()
    with database.connect() as conn:
        existing = conn.execute("SELECT * FROM sites WHERE id = ?", (site_id,)).fetchone()
        if not existing:
            raise SiteError("Site nao encontrado.")
        new_fav = 0 if existing["is_favorite"] else 1
        conn.execute("UPDATE sites SET is_favorite = ?, updated_at = ? WHERE id = ?", (new_fav, now, site_id))
        updated = dict(conn.execute("SELECT * FROM sites WHERE id = ?", (site_id,)).fetchone())
    database.enqueue_sync("sites", site_id, "upsert", updated)
    return bool(new_fav)


def delete_site(site_id, db=None):
    database = db or get_db()
    with database.connect() as conn:
        conn.execute("DELETE FROM sites WHERE id = ?", (site_id,))
    database.enqueue_sync("sites", site_id, "delete", {"id": site_id})
    sites = load_sites(db=database)
    if db is None:
        _sync_sites_json(sites)
    log.info("Site removido: %s", site_id)
    return sites


# --- Categorias de sites ---

def list_categories(db=None):
    database = db or get_db()
    with database.connect() as conn:
        rows = conn.execute("SELECT * FROM site_categories ORDER BY sort_order ASC, name ASC").fetchall()
        return [dict(r) for r in rows]


def add_category(name, color="#2F6FEB", db=None):
    clean = (name or "").strip()
    if not clean:
        raise SiteError("Informe o nome da categoria.")
    database = db or get_db()
    now = utc_now()
    item = {
        "id": f"cat_{uuid.uuid4().hex[:8]}",
        "name": clean,
        "color": color or "#2F6FEB",
        "sort_order": 10,
        "created_at": now,
        "updated_at": now,
    }
    try:
        with database.connect() as conn:
            conn.execute(
                "INSERT INTO site_categories(id, name, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                (item["id"], item["name"], item["color"], item["sort_order"], now, now),
            )
    except Exception as exc:
        raise SiteError("Ja existe uma categoria com esse nome.") from exc
    database.enqueue_sync("site_categories", item["id"], "upsert", item)
    return item


def delete_category(category_id, db=None):
    if category_id == "cat_geral":
        raise SiteError("A categoria Geral nao pode ser removida.")
    database = db or get_db()
    with database.connect() as conn:
        conn.execute("UPDATE sites SET category_id = 'cat_geral' WHERE category_id = ?", (category_id,))
        conn.execute("DELETE FROM site_categories WHERE id = ?", (category_id,))
    database.enqueue_sync("site_categories", category_id, "delete", {"id": category_id})


# --- Conjuntos de sites e ultima selecao ---

def list_site_sets(db=None):
    database = db or get_db()
    with database.connect() as conn:
        rows = conn.execute("SELECT * FROM site_sets ORDER BY is_last_selection DESC, name ASC").fetchall()
        result = []
        for r in rows:
            item = dict(r)
            item["site_ids"] = json.loads(item.get("site_ids_json") or "[]")
            item["is_last_selection"] = bool(item.get("is_last_selection"))
            result.append(item)
        return result


def save_site_set(name, site_ids, description="", set_id=None, is_last_selection=False, db=None):
    clean = (name or "").strip()
    if not clean:
        raise SiteError("Informe um nome para o conjunto de sites.")
    if not site_ids:
        raise SiteError("Selecione pelo menos um site para o conjunto.")
    database = db or get_db()
    now = utc_now()
    sid = set_id or new_id()
    ids_json = json.dumps(list(site_ids), ensure_ascii=False)
    with database.connect() as conn:
        conn.execute(
            """
            INSERT INTO site_sets(id, name, description, site_ids_json, is_last_selection, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(name) DO UPDATE SET
                description = excluded.description,
                site_ids_json = excluded.site_ids_json,
                is_last_selection = excluded.is_last_selection,
                updated_at = excluded.updated_at
            """,
            (sid, clean, description, ids_json, 1 if is_last_selection else 0, now, now),
        )
        saved = dict(conn.execute("SELECT * FROM site_sets WHERE name = ?", (clean,)).fetchone())
    database.enqueue_sync("site_sets", saved["id"], "upsert", saved)
    saved["site_ids"] = json.loads(saved["site_ids_json"])
    return saved


def delete_site_set(set_id, db=None):
    database = db or get_db()
    with database.connect() as conn:
        conn.execute("DELETE FROM site_sets WHERE id = ?", (set_id,))
    database.enqueue_sync("site_sets", set_id, "delete", {"id": set_id})


def save_last_site_selection(site_ids, db=None):
    database = db or get_db()
    database.set_preference("last_selected_site_ids", list(site_ids))


def load_last_site_selection(db=None):
    database = db or get_db()
    val = database.get_preference("last_selected_site_ids", [])
    return val if isinstance(val, list) else []