#!/usr/bin/env python3
"""
view_db.py - Interactive SQLite Database Inspector & Live Monitor
Specially designed for demonstrating database persistence and live backend changes to evaluators/teachers.
"""

import sqlite3
import os
import sys
import time
import datetime

# Ensure clean UTF-8 console output on Windows
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

DB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "library.db")

def get_connection():
    if not os.path.exists(DB_FILE):
        print(f"[ERROR] Database file '{DB_FILE}' not found. Run 'python server.py' first.")
        sys.exit(1)
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def print_table(cursor, query, title=""):
    cursor.execute(query)
    rows = cursor.fetchall()
    if not rows:
        print(f"\n--- {title} (0 rows found) ---")
        return

    cols = [d[0] for d in cursor.description]
    widths = [len(c) for c in cols]
    str_rows = []

    for r in rows:
        row_str = [str(r[c] if r[c] is not None else "NULL") for c in cols]
        for i, val in enumerate(row_str):
            if len(val) > 40:
                row_str[i] = val[:37] + "..."
            widths[i] = max(widths[i], len(row_str[i]))
        str_rows.append(row_str)

    # Format output
    header = " | ".join(c.ljust(widths[i]) for i, c in enumerate(cols))
    sep = "-+-".join("-" * widths[i] for i in range(len(cols)))

    if title:
        print(f"\n=== {title} ({len(rows)} records) ===")
    print(sep)
    print(header)
    print(sep)
    for r in str_rows:
        print(" | ".join(r[i].ljust(widths[i]) for i in range(len(cols))))
    print(sep)

def show_summary():
    conn = get_connection()
    cur = conn.cursor()
    size_kb = os.path.getsize(DB_FILE) / 1024
    mtime = datetime.datetime.fromtimestamp(os.path.getmtime(DB_FILE)).strftime('%Y-%m-%d %H:%M:%S')

    print("\n" + "=" * 65)
    print(" [DATABASE STATUS] SHELFWISE SQLITE DATABASE METRICS")
    print("=" * 65)
    print(f" Database File:    {DB_FILE}")
    print(f" File Size:        {size_kb:.2f} KB")
    print(f" Last Modified:    {mtime}")
    print(f" SQLite Engine:    v{sqlite3.sqlite_version}")
    print("-" * 65)

    tables = ['books', 'members', 'issues', 'reservations', 'fines', 'activities', 'settings']
    for tbl in tables:
        cur.execute(f"SELECT COUNT(*) FROM {tbl}")
        count = cur.fetchone()[0]
        print(f" Table '{tbl:<14}': {count:>4} rows")
    print("=" * 65)
    conn.close()

def live_watch():
    print("\n" + "=" * 65)
    print(" [LIVE WATCH MODE] Realtime Activity Monitor")
    print("=" * 65)
    print(" Perform any action in the browser (Issue, Return, Add Book)...")
    print(" This terminal will detect and display live changes instantly.")
    print(" Press Ctrl+C to return to menu.\n")

    conn = get_connection()
    cur = conn.cursor()

    cur.execute("SELECT MAX(ts) FROM activities")
    last_ts = cur.fetchone()[0] or 0

    try:
        while True:
            cur.execute("SELECT id, user_name, action, book_title, ts, tone FROM activities WHERE ts > ? ORDER BY ts ASC", (last_ts,))
            new_acts = cur.fetchall()
            for a in new_acts:
                last_ts = max(last_ts, a['ts'])
                act_time = datetime.datetime.fromtimestamp(a['ts'] / 1000).strftime('%H:%M:%S')
                print(f"[{act_time}] [DB COMMIT] {a['user_name']} performed '{a['action']}' on '{a['book_title']}' (ID: {a['id']})")

            time.sleep(0.8)
    except KeyboardInterrupt:
        print("\nExiting Live Watch Mode.")
    finally:
        conn.close()

def main():
    while True:
        show_summary()
        print("\nDemonstration Menu:")
        print(" [1] View 'books' table (Catalog, copies & availability)")
        print(" [2] View 'issues' table (Active & completed borrowings)")
        print(" [3] View 'members' table (Registered campus accounts)")
        print(" [4] View 'fines' table (Overdue calculations & payments)")
        print(" [5] View 'reservations' table (Pending & approved requests)")
        print(" [6] View 'activities' table (Audit trail logs)")
        print(" [7] Start LIVE WATCH MODE (watch DB update as you click in browser)")
        print(" [8] Run Custom SQL Query (e.g. SELECT * FROM ...)")
        print(" [0] Exit")

        choice = input("\nEnter choice [0-8]: ").strip()

        conn = get_connection()
        cur = conn.cursor()

        try:
            if choice == "1":
                print_table(cur, "SELECT id, title, author, category, available_copies, total_copies, issue_count FROM books ORDER BY id DESC LIMIT 20", "Books Catalog")
            elif choice == "2":
                print_table(cur, "SELECT id, member_id, book_id, issue_date, due_date, return_date FROM issues ORDER BY id DESC LIMIT 15", "Circulation Records (issues)")
            elif choice == "3":
                print_table(cur, "SELECT id, name, email, department, role, status FROM members", "Registered Members")
            elif choice == "4":
                print_table(cur, "SELECT id, member_id, book_id, due_date, return_date, days_overdue, amount, status FROM fines ORDER BY id DESC", "Overdue Fines")
            elif choice == "5":
                print_table(cur, "SELECT id, member_id, book_id, date, status FROM reservations ORDER BY id DESC", "Reservations")
            elif choice == "6":
                print_table(cur, "SELECT id, user_name, action, book_title, datetime(ts/1000, 'unixepoch', 'localtime') as logged_at FROM activities ORDER BY ts DESC LIMIT 12", "Audit Trail Activities")
            elif choice == "7":
                live_watch()
            elif choice == "8":
                q = input("\nEnter SQL Query: ").strip()
                if q:
                    print_table(cur, q, f"Query: {q}")
            elif choice == "0":
                print("Exiting.")
                break
        except Exception as e:
            print(f"\n[SQL ERROR]: {e}")
        finally:
            conn.close()

        input("\nPress Enter to return to menu...")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--watch":
        live_watch()
    else:
        main()
