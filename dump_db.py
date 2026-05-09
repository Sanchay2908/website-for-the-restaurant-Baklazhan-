"""Вывод содержимого restaurant.db в консоль. Запуск: py dump_db.py"""
import sqlite3
from pathlib import Path

DB = Path(__file__).resolve().parent / "restaurant.db"
if not DB.is_file():
    print("Файл не найден:", DB)
    print("Запустите один раз server.py — база создастся сама.")
    raise SystemExit(1)

conn = sqlite3.connect(DB)
conn.row_factory = sqlite3.Row
cur = conn.cursor()

print("Файл БД:", DB)
print()
for row in cur.execute(
    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
):
    print("Таблица:", row[0])

def show(title, sql):
    print("\n---", title, "---")
    rows = cur.execute(sql).fetchall()
    if not rows:
        print("(пусто)")
        return
    keys = rows[0].keys()
    print(" | ".join(keys))
    for r in rows:
        print(" | ".join(str(r[k]) for k in keys))

show("users", "SELECT id, email, name, created_at FROM users")
show("dishes", "SELECT id, name, category, price FROM dishes")
show("orders", "SELECT id, user_id, payment_method, total, created_at FROM orders")
show(
    "order_items",
    "SELECT id, order_id, dish_id, price_snapshot, removed_ingredients_json FROM order_items",
)

conn.close()
print("\nГотово.")
