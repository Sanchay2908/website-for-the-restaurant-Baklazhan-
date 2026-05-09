"""SQLite: схема, инициализация и операции. Файл БД рядом с приложением."""
import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "restaurant.db"


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = get_conn()
    try:
        conn.executescript(
            """
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS dishes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT,
                price REAL NOT NULL,
                category TEXT NOT NULL,
                image_path TEXT NOT NULL,
                ingredients_json TEXT NOT NULL DEFAULT '[]'
            );

            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id),
                payment_method TEXT NOT NULL,
                total REAL NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                dish_id INTEGER NOT NULL REFERENCES dishes(id),
                price_snapshot REAL NOT NULL,
                removed_ingredients_json TEXT NOT NULL DEFAULT '[]'
            );
            """
        )
        cur = conn.execute("SELECT COUNT(*) FROM dishes")
        if cur.fetchone()[0] == 0:
            seed_dishes(conn)
        conn.commit()
    finally:
        conn.close()


def seed_dishes(conn):
    dishes = [
        (
            "Баклажан по-грузински",
            "Запечённый баклажан с ореховым соусом сациви",
            890,
            "main",
            "images/dish-baklazhan-satsivi.svg",
            ["чеснок", "грецкий орех", "кинза", "масло оливковое"],
        ),
        (
            "Рататуй «Баклажан»",
            "Классика Прованса с фирменным акцентом",
            720,
            "main",
            "images/dish-ratatuy.svg",
            ["помидоры", "цукини", "лук", "тимьян", "пармезан"],
        ),
        (
            "Мусака",
            "Слоёная запеканка с баклажаном и соусом бешамель",
            950,
            "main",
            "images/dish-musaka.svg",
            ["фарш говяжий", "картофель", "яйцо", "молоко", "мускат"],
        ),
        (
            "Лимонад домашний",
            "Свежая мята, лайм, газированная вода",
            220,
            "drink",
            "images/drink-lemonade.svg",
            ["мята", "лайм", "сахарный сироп"],
        ),
        (
            "Морс ягодный",
            "Смородина, малина, холодная вода",
            180,
            "drink",
            "images/drink-mors.svg",
            ["смородина", "малина", "сахар"],
        ),
        (
            "Тирамису с баклажаном",
            "Авторский десерт шефа (без овоща в подаче — только вкус)",
            420,
            "dessert",
            "images/dessert-tiramisu.svg",
            ["маскарпоне", "кофе", "какао", "яйца"],
        ),
        (
            "Сорбет лавандовый",
            "Освежающий шарик с прованской лавандой",
            290,
            "dessert",
            "images/dessert-sorbet.svg",
            ["лаванда", "сахар", "лимон"],
        ),
    ]
    for name, desc, price, cat, img, ings in dishes:
        conn.execute(
            "INSERT INTO dishes (name, description, price, category, image_path, ingredients_json) VALUES (?,?,?,?,?,?)",
            (name, desc, price, cat, img, json.dumps(ings, ensure_ascii=False)),
        )


def user_by_email(email):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower().strip(),)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def user_by_id(uid):
    conn = get_conn()
    try:
        row = conn.execute("SELECT id, email, name, created_at FROM users WHERE id = ?", (uid,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def create_user(email, password_hash, name):
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO users (email, password_hash, name) VALUES (?,?,?)",
            (email.lower().strip(), password_hash, name.strip()),
        )
        conn.commit()
        return conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    except sqlite3.IntegrityError:
        return None
    finally:
        conn.close()


def list_dishes():
    conn = get_conn()
    try:
        rows = conn.execute(
            """
            SELECT id, name, description, price, category, image_path, ingredients_json FROM dishes
            ORDER BY CASE category WHEN 'main' THEN 1 WHEN 'drink' THEN 2 WHEN 'dessert' THEN 3 ELSE 9 END, id
            """
        ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["ingredients"] = json.loads(d.pop("ingredients_json") or "[]")
            out.append(d)
        return out
    finally:
        conn.close()


def get_dish(dish_id):
    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT id, name, description, price, category, image_path, ingredients_json FROM dishes WHERE id = ?",
            (dish_id,),
        ).fetchone()
        if not row:
            return None
        d = dict(row)
        d["ingredients"] = json.loads(d.pop("ingredients_json") or "[]")
        return d
    finally:
        conn.close()


def create_order(user_id, payment_method, items):
    """
    items: list of { dish_id, removed_ingredients: [] }
    Returns order id and total.
    """
    conn = get_conn()
    total = 0.0
    snapshots = []
    try:
        for it in items:
            dish = conn.execute("SELECT id, price FROM dishes WHERE id = ?", (it["dish_id"],)).fetchone()
            if not dish:
                raise ValueError("unknown_dish")
            price = float(dish["price"])
            total += price
            snapshots.append(
                {
                    "dish_id": dish["id"],
                    "price": price,
                    "removed": it.get("removed_ingredients") or [],
                }
            )
        cur = conn.execute(
            "INSERT INTO orders (user_id, payment_method, total) VALUES (?,?,?)",
            (user_id, payment_method, total),
        )
        order_id = cur.lastrowid
        for s in snapshots:
            conn.execute(
                "INSERT INTO order_items (order_id, dish_id, price_snapshot, removed_ingredients_json) VALUES (?,?,?,?)",
                (
                    order_id,
                    s["dish_id"],
                    s["price"],
                    json.dumps(s["removed"], ensure_ascii=False),
                ),
            )
        conn.commit()
        return order_id, total
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
