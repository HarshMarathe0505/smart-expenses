# Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
import http.client, json, pathlib, sys, tempfile, threading, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'server'))
import server


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.srv = server.serve('127.0.0.1', 0, cls.dir.name + '/t.sqlite')
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown(); cls.dir.cleanup()

    def call(self, method, path, body=None, token=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=10)
        h = {'Content-Type': 'application/json'}
        if token: h['Authorization'] = 'Bearer ' + token
        c.request(method, path, json.dumps(body) if body is not None else None, h)
        r = c.getresponse(); raw = r.read()
        return r.status, (json.loads(raw) if raw else {}), r

    def test_flow(self):
        s, b, _ = self.call('POST', '/api/signup', {'email': 'A@Example.com ', 'password': 'correct horse'})
        self.assertEqual(s, 200); tok = b['token']; self.assertEqual(b['email'], 'a@example.com')
        self.assertEqual(self.call('POST', '/api/signup', {'email': 'a@example.com', 'password': 'another pass'})[0], 409)
        self.assertEqual(self.call('POST', '/api/login', {'email': 'a@example.com', 'password': 'wrong password'})[0], 401)
        self.assertEqual(self.call('POST', '/api/login', {'email': 'nobody@example.com', 'password': 'whatever12'})[0], 401)
        s, b, _ = self.call('POST', '/api/login', {'email': 'a@example.com', 'password': 'correct horse'}); self.assertEqual(s, 200); tok2 = b['token']
        self.assertEqual(self.call('GET', '/api/data')[0], 401); self.assertEqual(self.call('GET', '/api/data', token='nope')[0], 401)
        s, b, _ = self.call('GET', '/api/data', token=tok); self.assertEqual((s, b['version'], b['data']), (200, 0, None))
        s, b, _ = self.call('PUT', '/api/data', {'base': 0, 'data': {'expenses': [{'id': 'x'}]}}, tok); self.assertEqual((s, b['version']), (200, 1))
        s, b, _ = self.call('PUT', '/api/data', {'base': 0, 'data': {'expenses': []}}, tok2); self.assertEqual((s, b['version']), (409, 1))  # stale write refused
        s, b, _ = self.call('GET', '/api/data', token=tok2); self.assertEqual(b['data'], {'expenses': [{'id': 'x'}]})  # the second sign-in sees it
        self.assertEqual(self.call('PUT', '/api/data', {'base': 1, 'data': 'not an object'}, tok)[0], 400)
        self.assertEqual(self.call('POST', '/api/logout', token=tok)[0], 200); self.assertEqual(self.call('GET', '/api/data', token=tok)[0], 401)
        self.assertEqual(self.call('GET', '/api/data', token=tok2)[0], 200)
        self.assertEqual(self.call('POST', '/api/delete', token=tok2)[0], 200); self.assertEqual(self.call('POST', '/api/login', {'email': 'a@example.com', 'password': 'correct horse'})[0], 401)

    def test_validation_and_headers(self):
        self.assertEqual(self.call('POST', '/api/signup', {'email': 'not-an-email', 'password': 'longenough1'})[0], 400)
        self.assertEqual(self.call('POST', '/api/signup', {'email': 'b@example.com', 'password': 'short'})[0], 400)
        s, _, r = self.call('GET', '/api/health'); self.assertEqual(s, 200); self.assertEqual(r.getheader('Cache-Control'), 'no-store')
        self.assertEqual(self.call('OPTIONS', '/api/data')[0], 204)

    def test_token_not_stored_in_clear(self):
        s, b, _ = self.call('POST', '/api/signup', {'email': 'c@example.com', 'password': 'longenough1'})
        rows = self.srv.RequestHandlerClass  # handler exists; inspect the db through a fresh connection
        import sqlite3; db = sqlite3.connect(self.dir.name + '/t.sqlite')
        self.assertEqual(db.execute('SELECT COUNT(*) FROM sessions WHERE token_hash=?', (b['token'],)).fetchone()[0], 0)
        self.assertNotIn(b'longenough1', db.execute('SELECT hash FROM users WHERE email=?', ('c@example.com',)).fetchone()[0])

    def test_rate_limit(self):
        lim = server.Limiter(3, 60)
        self.assertEqual([lim.allow('ip') for _ in range(5)], [True, True, True, False, False]); self.assertTrue(lim.allow('other'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
# Made by Harsh Marathe
