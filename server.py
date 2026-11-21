#!/usr/bin/env python3
"""
server.py - ShelfWise Library Management System Backend Server
A complete, multi-threaded REST API and static file web server built with Python standard library.
Connects with SQLite database (database.py) to manage books, members, issues, reservations, fines, and reports.
"""

import http.server
import socketserver
import urllib.parse
import json
import os
import sys
import mimetypes
import traceback
import sqlite3
import datetime
from typing import Dict, Any, Tuple, Optional

import database

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PORT = 8000

class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

class LibraryRequestHandler(http.server.BaseHTTPRequestHandler):
    server_version = "ShelfWiseServer/2.4"

    # =========================================================================
    # Helpers
    # =========================================================================

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")

    def _send_json(self, data: Any, status: int = 200):
        body = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message: str, status: int = 400):
        self._send_json({"error": message, "status": status}, status=status)

    def _read_json_body(self) -> Dict[str, Any]:
        content_length = int(self.headers.get("Content-Length", 0))
        if content_length <= 0:
            return {}
        raw = self.rfile.read(content_length).decode("utf-8")
        try:
            return json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            raise ValueError("Malformed JSON payload.")

    # =========================================================================
    # OPTIONS Preflight
    # =========================================================================

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    # =========================================================================
    # GET Handlers
    # =========================================================================

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query_params = urllib.parse.parse_qs(parsed.query)

        # Helper to get single query parameter
        def q(name, default=""):
            return query_params.get(name, [default])[0]

        try:
            # 1. API: Health Check
            if path == "/api/health":
                db_exists = os.path.exists(database.DB_FILE)
                size_kb = round(os.path.getsize(database.DB_FILE) / 1024, 1) if db_exists else 0
                dash = database.get_dashboard_data()
                return self._send_json({
                    "status": "online",
                    "database": "connected",
                    "db_engine": "SQLite",
                    "sqlite_version": sqlite3.sqlite_version,
                    "db_size_kb": size_kb,
                    "records": dash["kpi"]
                })

            # 2. API: Dashboard
            if path == "/api/dashboard":
                return self._send_json(database.get_dashboard_data())

            # 3. API: Reports & Analytics
            if path == "/api/reports":
                return self._send_json(database.get_reports_data())

            # 4. API: Books
            if path == "/api/books":
                books = database.get_books(query=q("q"), category=q("category"), sort=q("sort", "title"))
                return self._send_json(books)

            if path.startswith("/api/books/"):
                book_id = urllib.parse.unquote(path[len("/api/books/"):])
                book = database.get_book_by_id(book_id)
                if not book:
                    return self._send_error(f"Book '{book_id}' not found.", 404)
                return self._send_json(book)

            # 5. API: Members
            if path == "/api/members":
                members = database.get_members(query=q("q"), role=q("role"), status=q("status"))
                return self._send_json(members)

            if path.startswith("/api/members/"):
                member_id = urllib.parse.unquote(path[len("/api/members/"):])
                member = database.get_member_by_id(member_id)
                if not member:
                    return self._send_error(f"Member '{member_id}' not found.", 404)
                return self._send_json(member)

            # 6. API: Circulation (Issues)
            if path == "/api/issues":
                issues = database.get_issues(status_filter=q("status"), member_id=q("member_id"))
                return self._send_json(issues)

            # 7. API: Reservations
            if path == "/api/reservations":
                return self._send_json(database.get_reservations())

            # 8. API: Fines
            if path == "/api/fines":
                return self._send_json(database.get_fines())

            # 9. API: Settings
            if path == "/api/settings":
                return self._send_json(database.get_settings())

            # 10. API: Export full DB
            if path == "/api/export":
                return self._send_json(database.export_all())

            # 11. Static File Serving
            self._serve_static(path)

        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500)

    # =========================================================================
    # POST Handlers
    # =========================================================================

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            # API: Add Book
            if path == "/api/books":
                for required in ["title", "author", "isbn"]:
                    if not body.get(required):
                        return self._send_error(f"Missing required field: {required}")
                user_name = body.get("user_name", "Admin")
                new_book = database.add_book(body, user_name=user_name)
                return self._send_json(new_book, status=201)

            # API: Add Member
            if path == "/api/members":
                for required in ["name", "email", "department", "phone"]:
                    if not body.get(required):
                        return self._send_error(f"Missing required field: {required}")
                user_name = body.get("user_name", "Admin")
                new_member = database.add_member(body, user_name=user_name)
                return self._send_json(new_member, status=201)

            # API: Issue Book
            if path == "/api/issues":
                member_id = body.get("memberId") or body.get("member_id")
                book_id = body.get("bookId") or body.get("book_id")
                due_date = body.get("dueDate") or body.get("due_date")
                user_name = body.get("user_name", "Admin")

                if not member_id or not book_id or not due_date:
                    return self._send_error("Fields memberId, bookId, and dueDate are required.")

                result = database.issue_book(member_id, book_id, due_date, user_name=user_name)
                return self._send_json(result, status=201)

            # API: Return Book
            if path.startswith("/api/issues/") and path.endswith("/return"):
                issue_id = path[len("/api/issues/"): -len("/return")]
                user_name = body.get("user_name", "Admin")
                result = database.return_book(issue_id, user_name=user_name)
                return self._send_json(result)

            # API: Create Reservation
            if path == "/api/reservations":
                member_id = body.get("memberId") or body.get("member_id")
                book_id = body.get("bookId") or body.get("book_id")
                user_name = body.get("user_name", "Student")
                if not member_id or not book_id:
                    return self._send_error("memberId and bookId are required.")
                res = database.add_reservation(member_id, book_id, user_name=user_name)
                return self._send_json(res, status=201)

            # API: Pay Fine
            if path.startswith("/api/fines/") and path.endswith("/pay"):
                fine_id = path[len("/api/fines/"): -len("/pay")]
                user_name = body.get("user_name", "Admin")
                success = database.pay_fine(fine_id, user_name=user_name)
                if not success:
                    return self._send_error("Fine record not found.", 404)
                return self._send_json({"success": True, "fine_id": fine_id, "status": "Paid"})

            # API: Settings Update
            if path == "/api/settings":
                updated = database.update_settings(body)
                return self._send_json(updated)

            # API: Reset Database to default seed
            if path == "/api/reset":
                database.reset_db_to_seed()
                return self._send_json({"message": "Database reset to initial demo state successfully."})

            self._send_error(f"Unknown endpoint: {path}", 404)

        except ValueError as ve:
            self._send_error(str(ve), 400)
        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500)

    # =========================================================================
    # PUT & PATCH Handlers
    # =========================================================================

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            # API: Update Book
            if path.startswith("/api/books/"):
                book_id = urllib.parse.unquote(path[len("/api/books/"):])
                user_name = body.get("user_name", "Admin")
                updated = database.update_book(book_id, body, user_name=user_name)
                if not updated:
                    return self._send_error(f"Book '{book_id}' not found.", 404)
                return self._send_json(updated)

            # API: Update Member
            if path.startswith("/api/members/"):
                member_id = urllib.parse.unquote(path[len("/api/members/"):])
                user_name = body.get("user_name", "Admin")
                updated = database.update_member(member_id, body, user_name=user_name)
                if not updated:
                    return self._send_error(f"Member '{member_id}' not found.", 404)
                return self._send_json(updated)

            self._send_error(f"Endpoint not supported for PUT: {path}", 404)
        except ValueError as ve:
            self._send_error(str(ve), 400)
        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500)

    def do_PATCH(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            # API: Update Reservation status
            if path.startswith("/api/reservations/"):
                res_id = urllib.parse.unquote(path[len("/api/reservations/"):])
                status = body.get("status")
                user_name = body.get("user_name", "Admin")
                if not status:
                    return self._send_error("Status is required.")
                success = database.update_reservation_status(res_id, status, user_name=user_name)
                if not success:
                    return self._send_error(f"Reservation '{res_id}' not found.", 404)
                return self._send_json({"success": True, "res_id": res_id, "status": status})

            self._send_error(f"Endpoint not supported for PATCH: {path}", 404)
        except ValueError as ve:
            self._send_error(str(ve), 400)
        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500)

    # =========================================================================
    # DELETE Handlers
    # =========================================================================

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            # API: Delete Book
            if path.startswith("/api/books/"):
                book_id = urllib.parse.unquote(path[len("/api/books/"):])
                user_name = self.headers.get("X-User-Name", "Admin")
                success = database.delete_book(book_id, user_name=user_name)
                if not success:
                    return self._send_error(f"Book '{book_id}' not found.", 404)
                return self._send_json({"success": True, "message": f"Book '{book_id}' deleted."})

            self._send_error(f"Endpoint not supported for DELETE: {path}", 404)
        except ValueError as ve:
            self._send_error(str(ve), 400)
        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500)

    # =========================================================================
    # Static File Server
    # =========================================================================

    def _serve_static(self, path: str):
        if path in ("", "/"):
            path = "/index.html"

        # Sanitize path to prevent directory traversal
        rel_path = path.lstrip("/")
        full_path = os.path.abspath(os.path.join(BASE_DIR, rel_path))

        # Check path stays within BASE_DIR
        if not full_path.startswith(BASE_DIR) or not os.path.exists(full_path) or os.path.isdir(full_path):
            self.send_response(404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"404 Not Found")
            return

        mime_type, _ = mimetypes.guess_type(full_path)
        if not mime_type:
            mime_type = "application/octet-stream"
        if mime_type.startswith("text/") or mime_type in ("application/javascript", "application/json"):
            mime_type += "; charset=utf-8"

        with open(full_path, "rb") as f:
            content = f.read()

        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache, must-revalidate")
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, format, *args):
        """Clean custom console logger."""
        sys.stderr.write(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] {args[0]} - {args[1]} {args[2]}\n")


def find_available_port(start_port: int = DEFAULT_PORT) -> int:
    """Find an available port starting from start_port."""
    import socket
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("0.0.0.0", port))
                return port
            except OSError:
                port += 1
    return start_port

def get_local_ip() -> str:
    """Retrieve local network IPv4 address for multi-device LAN/Hotspot testing."""
    import socket
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"

def run_server(port: Optional[int] = None):
    # Ensure database is initialized
    database.init_db()

    env_port = os.environ.get("PORT")
    if env_port:
        actual_port = int(env_port)
    elif port:
        actual_port = port
    else:
        actual_port = find_available_port(DEFAULT_PORT)

    server_address = ("0.0.0.0", actual_port)
    httpd = ThreadingHTTPServer(server_address, LibraryRequestHandler)
    local_ip = get_local_ip()

    print("=" * 70)
    print(" [SHELFWISE LIBRARY MANAGEMENT SYSTEM SERVER]")
    print(f" SQLite Database: Connected ({os.path.basename(database.DB_FILE)})")
    print(f" Local Access:   http://localhost:{actual_port}")
    if local_ip != "127.0.0.1":
        print(f" Network Access: http://{local_ip}:{actual_port} (Same Wi-Fi / Hotspot)")
    print(f" REST API Base:  http://localhost:{actual_port}/api/health")
    print("=" * 70)
    print(" Ready for practical exam demonstration. Press Ctrl+C to stop.")

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping ShelfWise Server...")
        httpd.server_close()
        print("Server stopped cleanly.")

if __name__ == "__main__":
    requested_port = None
    if len(sys.argv) > 1:
        try:
            requested_port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(requested_port)
