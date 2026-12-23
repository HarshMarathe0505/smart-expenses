#!/usr/bin/env python3
# Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
"""Account and sync server for Smart Expenses. Standard library only.

    python3 server/server.py --port 8787 --db smart-expenses.sqlite

It stores one JSON document per account and nothing else. Run it behind HTTPS (a reverse proxy such as Caddy or nginx)
whenever it is reachable from the internet: passwords and your spending travel in each request.
"""
import argparse, hashlib, hmac, json, re, secrets, sqlite3, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 3_000_000
ITERATIONS = 310_000
SESSION_DAYS = 90
EMAIL = re.compile(r'^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$')


class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.Lock()
        self.db.executescript('''
            CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL, created REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS data (user_id INTEGER PRIMARY KEY, version INTEGER NOT NULL, body TEXT NOT NULL, updated REAL NOT NULL);
        ''')

    @staticmethod
    def hash_password(password, salt):
        return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, ITERATIONS)

    def signup(self, email, password):
        salt = secrets.token_bytes(16)
        pw = self.hash_password(password, salt)
        with self.lock:
            try:
                cur = self.db.execute('INSERT INTO users (email, salt, hash, created) VALUES (?,?,?,?)', (email, salt, pw, time.time()))
                self.db.commit()
            except sqlite3.IntegrityError:
                return None
            return cur.lastrowid

    def check_login(self, email, password):
        with self.lock:
            row = self.db.execute('SELECT id, salt, hash FROM users WHERE email=?', (email,)).fetchone()
        # Hash even when the account does not exist, so timing does not reveal which emails are registered.
        salt = row[1] if row else b'\0' * 16
        pw = self.hash_password(password, salt)
        return row[0] if row and hmac.compare_digest(pw, row[2]) else None

    def new_session(self, user_id):
        token = secrets.token_urlsafe(32)
        with self.lock:
            self.db.execute('INSERT INTO sessions VALUES (?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), user_id, time.time()))
            self.db.commit()
        return token

    def user_for(self, token):
        h = hashlib.sha256(token.encode()).hexdigest()
        with self.lock:
            row = self.db.execute('SELECT user_id, created FROM sessions WHERE token_hash=?', (h,)).fetchone()
            if row and time.time() - row[1] > SESSION_DAYS * 86400:
                self.db.execute('DELETE FROM sessions WHERE token_hash=?', (h,)); self.db.commit(); return None
        return row[0] if row else None

    def end_session(self, token):
        with self.lock:
            self.db.execute('DELETE FROM sessions WHERE token_hash=?', (hashlib.sha256(token.encode()).hexdigest(),)); self.db.commit()

    def get_data(self, user_id):
        with self.lock:
            row = self.db.execute('SELECT version, body FROM data WHERE user_id=?', (user_id,)).fetchone()
        return (row[0], json.loads(row[1])) if row else (0, None)

    def put_data(self, user_id, base, body):
        """Saves only if the client has seen the latest version. Returns (ok, version)."""
        with self.lock:
            row = self.db.execute('SELECT version FROM data WHERE user_id=?', (user_id,)).fetchone()
            current = row[0] if row else 0
            if base != current:
                return False, current
            self.db.execute('INSERT INTO data (user_id, version, body, updated) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET version=excluded.version, body=excluded.body, updated=excluded.updated',
                            (user_id, current + 1, body, time.time()))
            self.db.commit()
            return True, current + 1

    def delete_account(self, user_id):
        with self.lock:
            for table in ('sessions', 'data'):
                self.db.execute(f'DELETE FROM {table} WHERE user_id=?', (user_id,))
            self.db.execute('DELETE FROM users WHERE id=?', (user_id,)); self.db.commit()


class Limiter:
    """At most `limit` sign-in or sign-up attempts per address in `window` seconds."""
    def __init__(self, limit=10, window=900):
        self.limit, self.window, self.hits, self.lock = limit, window, {}, threading.Lock()

    def allow(self, key):
        now = time.time()
        with self.lock:
            recent = [t for t in self.hits.get(key, []) if now - t < self.window]
            if len(recent) >= self.limit:
                self.hits[key] = recent; return False
            self.hits[key] = recent + [now]; return True


def make_handler(store, limiter):
    class Handler(BaseHTTPRequestHandler):
        server_version = 'SmartExpensesSync'

        def log_message(self, *a):  # keep passwords and tokens out of logs
            pass

        def reply(self, code, obj=None):
            body = json.dumps(obj if obj is not None else {}).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Access-Control-Allow-Origin', '*')  # tokens travel in a header, never in cookies
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(body)

        def body(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n > MAX_BODY:
                raise ValueError('too large')
            return json.loads(self.rfile.read(n) or b'{}')

        def token(self):
            h = self.headers.get('Authorization', '')
            return h[7:] if h.startswith('Bearer ') else ''

        def user(self):
            t = self.token()
            return (store.user_for(t) if t else None), t

        def do_OPTIONS(self):
            self.reply(204)

        def do_GET(self):
            if self.path == '/api/health':
                return self.reply(200, {'ok': True})
            if self.path == '/api/data':
                uid, _ = self.user()
                if not uid:
                    return self.reply(401, {'error': 'Please sign in again.'})
                version, data = store.get_data(uid)
                return self.reply(200, {'version': version, 'data': data})
            self.reply(404, {'error': 'Not found'})

        def do_PUT(self):
            if self.path != '/api/data':
                return self.reply(404, {'error': 'Not found'})
            uid, _ = self.user()
            if not uid:
                return self.reply(401, {'error': 'Please sign in again.'})
            try:
                b = self.body()
                data, base = b['data'], int(b['base'])
                if not isinstance(data, dict):
                    raise ValueError('data')
            except Exception:
                return self.reply(400, {'error': 'Bad request'})
            ok, version = store.put_data(uid, base, json.dumps(data, separators=(',', ':')))
            self.reply(200 if ok else 409, {'version': version, 'error': None if ok else 'Newer data exists. Merge and try again.'})

        def do_POST(self):
            try:
                b = self.body()
            except Exception:
                return self.reply(400, {'error': 'Bad request'})
            if self.path in ('/api/signup', '/api/login'):
                email, password = str(b.get('email', '')).strip().lower(), str(b.get('password', ''))
                if not limiter.allow(self.client_address[0]):
                    return self.reply(429, {'error': 'Too many attempts. Wait a few minutes.'})
                if self.path == '/api/signup':
                    if not EMAIL.match(email):
                        return self.reply(400, {'error': 'Enter a valid email address.'})
                    if len(password) < 8 or len(password) > 200:
                        return self.reply(400, {'error': 'Use a password of at least 8 characters.'})
                    uid = store.signup(email, password)
                    if not uid:
                        return self.reply(409, {'error': 'That email already has an account. Sign in instead.'})
                else:
                    uid = store.check_login(email, password)
                    if not uid:
                        return self.reply(401, {'error': 'Wrong email or password.'})
                return self.reply(200, {'token': store.new_session(uid), 'email': email})
            if self.path == '/api/logout':
                uid, t = self.user()
                if uid:
                    store.end_session(t)
                return self.reply(200)
            if self.path == '/api/delete':
                uid, _ = self.user()
                if not uid:
                    return self.reply(401, {'error': 'Please sign in again.'})
                store.delete_account(uid)
                return self.reply(200)
            self.reply(404, {'error': 'Not found'})
    return Handler


def serve(host='127.0.0.1', port=8787, db='smart-expenses.sqlite'):
    srv = ThreadingHTTPServer((host, port), make_handler(Store(db), Limiter()))
    return srv


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--port', type=int, default=8787)
    ap.add_argument('--db', default='smart-expenses.sqlite')
    a = ap.parse_args()
    print(f'Smart Expenses sync server on http://{a.host}:{a.port}  (database: {a.db})')
    serve(a.host, a.port, a.db).serve_forever()
# Made by Harsh Marathe
