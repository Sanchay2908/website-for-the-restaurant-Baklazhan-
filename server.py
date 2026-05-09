"""
Запуск: из папки site выполнить  python server.py
Открыть: http://127.0.0.1:5000/  или  index.html с диска (при запущенном сервере — данные в restaurant.db)
БД: restaurant.db в этой же папке.
"""
import secrets
from typing import Optional
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory, session
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import database as db

BASE_DIR = Path(__file__).resolve().parent
SECRET_FILE = BASE_DIR / ".flask_secret"


def load_or_create_secret():
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip()
    key = secrets.token_hex(32)
    SECRET_FILE.write_text(key, encoding="utf-8")
    return key


app = Flask(__name__, static_folder=None)
app.secret_key = load_or_create_secret()
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"


def _serializer():
    return URLSafeTimedSerializer(app.secret_key, salt="baklazhan-user-v1")


def make_auth_token(user_id: int) -> str:
    return _serializer().dumps({"uid": int(user_id)})


def read_auth_token(token: Optional[str]):
    if not token:
        return None
    try:
        data = _serializer().loads(token, max_age=60 * 60 * 24 * 90)
        return int(data["uid"])
    except (BadSignature, SignatureExpired, KeyError, TypeError, ValueError):
        return None


def current_user_id():
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        uid = read_auth_token(auth[7:].strip())
        if uid:
            return uid
    return session.get("user_id")


@app.before_request
def handle_api_preflight():
    if request.method == "OPTIONS" and request.path.startswith("/api/"):
        return "", 204


@app.after_request
def cors_for_api(resp):
    if not request.path.startswith("/api/"):
        return resp
    origin = request.headers.get("Origin")
    if origin:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Credentials"] = "true"
    else:
        resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return resp


@app.route("/")
def index():
    index_path = BASE_DIR / "index.html"
    if index_path.is_file():
        return send_from_directory(BASE_DIR, "index.html", mimetype="text/html; charset=utf-8")
    return send_from_directory(BASE_DIR, "html", mimetype="text/html; charset=utf-8")


@app.route("/styles.css")
def serve_css():
    return send_from_directory(BASE_DIR, "styles.css", mimetype="text/css; charset=utf-8")


@app.route("/app.js")
def serve_js():
    return send_from_directory(BASE_DIR, "app.js", mimetype="application/javascript; charset=utf-8")


@app.route("/images/<path:name>")
def images(name):
    return send_from_directory(BASE_DIR / "images", name)


@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""
    name = (data.get("name") or "").strip()
    if not email or not password or not name:
        return jsonify({"ok": False, "error": "Заполните все поля"}), 400
    if len(password) < 6:
        return jsonify({"ok": False, "error": "Пароль не короче 6 символов"}), 400
    ph = generate_password_hash(password)
    uid = db.create_user(email, ph, name)
    if uid is None:
        return jsonify({"ok": False, "error": "Email уже зарегистрирован"}), 409
    session["user_id"] = uid
    token = make_auth_token(uid)
    return jsonify(
        {
            "ok": True,
            "user": {"id": uid, "email": email.lower(), "name": name},
            "token": token,
        }
    )


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if not email or not password:
        return jsonify({"ok": False, "error": "Введите email и пароль"}), 400
    user = db.user_by_email(email)
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"ok": False, "error": "Неверный email или пароль"}), 401
    session["user_id"] = user["id"]
    token = make_auth_token(user["id"])
    return jsonify(
        {
            "ok": True,
            "user": {"id": user["id"], "email": user["email"], "name": user["name"]},
            "token": token,
        }
    )


@app.route("/api/logout", methods=["POST"])
def logout():
    session.pop("user_id", None)
    return jsonify({"ok": True})


@app.route("/api/me")
def me():
    uid = current_user_id()
    if not uid:
        return jsonify({"ok": True, "user": None})
    user = db.user_by_id(uid)
    if not user:
        session.pop("user_id", None)
        return jsonify({"ok": True, "user": None})
    return jsonify({"ok": True, "user": user})


@app.route("/api/menu")
def menu():
    return jsonify({"ok": True, "dishes": db.list_dishes()})


@app.route("/api/order", methods=["POST"])
def place_order():
    uid = current_user_id()
    if not uid:
        return jsonify({"ok": False, "error": "Войдите в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    payment = (data.get("payment_method") or "").strip()
    items = data.get("items")
    if payment not in ("card", "cash"):
        return jsonify({"ok": False, "error": "Выберите способ оплаты"}), 400
    if not isinstance(items, list) or len(items) == 0:
        return jsonify({"ok": False, "error": "Корзина пуста"}), 400
    normalized = []
    for it in items:
        if not isinstance(it, dict) or "dish_id" not in it:
            continue
        try:
            did = int(it["dish_id"])
        except (TypeError, ValueError):
            continue
        removed = it.get("removed_ingredients")
        if not isinstance(removed, list):
            removed = []
        removed = [str(x) for x in removed]
        normalized.append({"dish_id": did, "removed_ingredients": removed})
    if not normalized:
        return jsonify({"ok": False, "error": "Некорректные позиции заказа"}), 400
    try:
        order_id, total = db.create_order(uid, payment, normalized)
    except ValueError:
        return jsonify({"ok": False, "error": "Блюдо не найдено"}), 400
    return jsonify({"ok": True, "order_id": order_id, "total": total})


if __name__ == "__main__":
    db.init_db()
    print("БД:", db.DB_PATH)
    print("Сайт: http://127.0.0.1:5000/")
    print("Можно также открыть index.html с диска — при запущенном сервере запросы пойдут в эту БД.")
    app.run(host="127.0.0.1", port=5000, debug=True)
