"""
database.py - SQLite Database Connection & Management for ShelfWise Library System
Handles schema creation, relational data modeling, constraints, transactions,
seed data initialization, and CRUD operations.
"""

import sqlite3
import os
import datetime
from typing import Dict, List, Any, Optional

DB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "library.db")

def get_db_connection() -> sqlite3.Connection:
    """Create a database connection with row factory and foreign keys enabled."""
    conn = sqlite3.connect(DB_FILE, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db(force_reset: bool = False):
    """Initialize database tables and seed if empty."""
    conn = get_db_connection()
    cur = conn.cursor()

    if force_reset:
        cur.executescript("""
            DROP TABLE IF EXISTS activities;
            DROP TABLE IF EXISTS fines;
            DROP TABLE IF EXISTS reservations;
            DROP TABLE IF EXISTS issues;
            DROP TABLE IF EXISTS members;
            DROP TABLE IF EXISTS books;
            DROP TABLE IF EXISTS settings;
        """)

    cur.executescript("""
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS books (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            category TEXT NOT NULL,
            isbn TEXT NOT NULL UNIQUE,
            publisher TEXT DEFAULT 'TMSL Press',
            year INTEGER DEFAULT 2024,
            shelf TEXT NOT NULL,
            total_copies INTEGER NOT NULL CHECK (total_copies >= 1),
            available_copies INTEGER NOT NULL CHECK (available_copies >= 0),
            rating REAL DEFAULT 4.5,
            issue_count INTEGER DEFAULT 0,
            cover_bg TEXT DEFAULT '#1e293b',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS members (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            department TEXT NOT NULL,
            phone TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('Admin', 'Librarian', 'Faculty', 'Student')),
            status TEXT NOT NULL CHECK(status IN ('Active', 'Suspended')),
            joined_date TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS issues (
            id TEXT PRIMARY KEY,
            member_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            issue_date TEXT NOT NULL,
            due_date TEXT NOT NULL,
            return_date TEXT DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
            FOREIGN KEY (book_id) REFERENCES books (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS reservations (
            id TEXT PRIMARY KEY,
            member_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            date TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('Pending', 'Approved', 'Completed', 'Cancelled')),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
            FOREIGN KEY (book_id) REFERENCES books (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS fines (
            id TEXT PRIMARY KEY,
            issue_id TEXT,
            member_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            due_date TEXT NOT NULL,
            return_date TEXT,
            days_overdue INTEGER NOT NULL DEFAULT 0,
            amount REAL NOT NULL DEFAULT 0.0,
            status TEXT NOT NULL CHECK(status IN ('Unpaid', 'Paid')),
            paid_date TEXT DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (issue_id) REFERENCES issues (id) ON DELETE SET NULL,
            FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
            FOREIGN KEY (book_id) REFERENCES books (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS activities (
            id TEXT PRIMARY KEY,
            user_name TEXT NOT NULL,
            action TEXT NOT NULL,
            book_title TEXT NOT NULL,
            ts INTEGER NOT NULL,
            tone TEXT DEFAULT 'info'
        );

        -- Performance Indexes
        CREATE INDEX IF NOT EXISTS idx_books_category ON books(category);
        CREATE INDEX IF NOT EXISTS idx_issues_member ON issues(member_id);
        CREATE INDEX IF NOT EXISTS idx_issues_book ON issues(book_id);
        CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(return_date);
        CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
        CREATE INDEX IF NOT EXISTS idx_fines_status ON fines(status);
    """)

    # Initialize settings if empty
    cur.execute("SELECT COUNT(*) FROM settings")
    if cur.fetchone()[0] == 0:
        cur.executemany("INSERT INTO settings (key, value) VALUES (?, ?)", [
            ('fine_per_day', '5'),
            ('default_borrow_days', '14'),
            ('library_name', 'ShelfWise | Techno Main Salt Lake Central Library'),
            ('institution', 'Techno Main Salt Lake')
        ])

    # Check if books table is empty, if so, seed database
    cur.execute("SELECT COUNT(*) FROM books")
    if cur.fetchone()[0] == 0:
        seed_data(conn)

    conn.commit()
    conn.close()

def _today() -> str:
    return datetime.date.today().isoformat()

def _shift(days: int) -> str:
    return (datetime.date.today() + datetime.timedelta(days=days)).isoformat()

def seed_data(conn: sqlite3.Connection):
    """Seed initial records into SQLite."""
    cur = conn.cursor()

    books = [
        ('BK-1001', 'Clean Code', 'Robert C. Martin', 'Computer Science', '978-0132350884', 'Prentice Hall', 2008, 'CS-01', 8, 5, 4.8, 42, '#1e293b'),
        ('BK-1002', 'The Pragmatic Programmer', 'Andrew Hunt, David Thomas', 'Computer Science', '978-0201616224', 'Addison-Wesley', 1999, 'CS-01', 6, 2, 4.9, 38, '#0f172a'),
        ('BK-1003', 'Database System Concepts', 'Abraham Silberschatz', 'Information Technology', '978-0078022159', 'McGraw-Hill', 2019, 'IT-03', 12, 7, 4.6, 55, '#1e3a8a'),
        ('BK-1004', 'Operating System Concepts', 'Abraham Silberschatz, Peter B. Galvin', 'Computer Science', '978-1118063330', 'Wiley', 2018, 'CS-02', 10, 4, 4.5, 49, '#0369a1'),
        ('BK-1005', 'Computer Networks', 'Andrew S. Tanenbaum', 'Electronics & Communication', '978-0132126953', 'Pearson', 2013, 'ECE-04', 9, 3, 4.7, 31, '#047857'),
        ('BK-1006', 'Artificial Intelligence: A Modern Approach', 'Stuart Russell, Peter Norvig', 'Artificial Intelligence', '978-0134610993', 'Pearson', 2020, 'AI-01', 7, 1, 4.9, 64, '#6b21a8'),
        ('BK-1007', 'Machine Learning', 'Tom M. Mitchell', 'Artificial Intelligence', '978-0070428072', 'McGraw-Hill', 1997, 'AI-02', 5, 3, 4.4, 22, '#581c87'),
        ('BK-1008', 'Python Crash Course', 'Eric Matthes', 'Computer Science', '978-1593279288', 'No Starch Press', 2019, 'CS-04', 15, 9, 4.8, 78, '#15803d'),
        ('BK-1009', 'JavaScript: The Definitive Guide', 'David Flanagan', 'Computer Science', '978-1491952023', "O'Reilly", 2020, 'CS-03', 8, 4, 4.6, 29, '#b45309'),
        ('BK-1010', 'Introduction to Algorithms', 'Thomas H. Cormen', 'Computer Science', '978-0262033848', 'MIT Press', 2009, 'CS-02', 14, 6, 4.9, 88, '#b91c1c'),
        ('BK-1011', 'Computer Organization and Design', 'David A. Patterson', 'Electronics & Computer Science', '978-0128122754', 'Morgan Kaufmann', 2017, 'ECS-01', 6, 3, 4.5, 19, '#334155'),
        ('BK-1012', 'Software Engineering', 'Ian Sommerville', 'Computer Science', '978-0133943030', 'Pearson', 2015, 'CS-05', 8, 5, 4.3, 24, '#1e293b'),
        ('BK-1013', 'Data Structures and Algorithms in Java', 'Robert Lafore', 'Computer Science', '978-0672324536', 'Sams Publishing', 2002, 'CS-02', 11, 7, 4.7, 45, '#0f172a'),
        ('BK-1014', 'Deep Learning', 'Ian Goodfellow, Yoshua Bengio', 'Artificial Intelligence', '978-0262035613', 'MIT Press', 2016, 'AI-01', 4, 1, 4.8, 33, '#4c1d95'),
        ('BK-1015', 'Design Patterns: Elements of Reusable Software', 'Erich Gamma, Richard Helm', 'Computer Science', '978-0201633610', 'Addison-Wesley', 1994, 'CS-01', 7, 4, 4.9, 51, '#1e1b4b'),
        ('BK-1016', 'Let Us C', 'Yashavant Kanetkar', 'Computer Science', '978-9388511742', 'BPB Publications', 2020, 'CS-04', 20, 12, 4.5, 110, '#854d0e'),
        ('BK-1017', 'Head First Java', 'Kathy Sierra, Bert Bates', 'Computer Science', '978-0596009205', "O'Reilly", 2005, 'CS-04', 9, 5, 4.6, 40, '#9a3412'),
        ('BK-1018', 'Digital Logic and Computer Design', 'M. Morris Mano', 'Electronics & Communication', '978-9332542525', 'Pearson', 2016, 'ECE-02', 10, 6, 4.4, 27, '#065f46'),
        ('BK-1019', 'Web Technologies', 'Uttam K. Roy', 'Information Technology', '978-0198066224', 'Oxford University Press', 2010, 'IT-01', 8, 4, 4.2, 18, '#1e40af'),
        ('BK-1020', 'Cloud Computing: Concepts & Architecture', 'Thomas Erl', 'Information Technology', '978-0133387520', 'Prentice Hall', 2013, 'IT-02', 6, 3, 4.5, 25, '#0284c7')
    ]
    cur.executemany("""
        INSERT INTO books (id, title, author, category, isbn, publisher, year, shelf, total_copies, available_copies, rating, issue_count, cover_bg)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, books)

    members = [
        ('TMSL-M-01', 'Arka Guha', 'arka.guha@technomain.ac.in', 'Computer Science', '+91 98301 12345', 'Admin', 'Active', '2022-08-15'),
        ('TMSL-M-02', 'Ananya Das', 'ananya.das@technomain.ac.in', 'Information Technology', '+91 98302 23456', 'Librarian', 'Active', '2023-01-10'),
        ('TMSL-M-03', 'Sourav Roy', 'sourav.roy@technomain.ac.in', 'Electronics & Communication', '+91 98303 34567', 'Student', 'Active', '2023-07-20'),
        ('TMSL-M-04', 'Priya Sharma', 'priya.sharma@technomain.ac.in', 'Computer Science', '+91 98304 45678', 'Student', 'Active', '2023-08-01'),
        ('TMSL-M-05', 'Dr. Abhijit Mukherjee', 'abhijit.m@technomain.ac.in', 'Electronics & Computer Science', '+91 98305 56789', 'Faculty', 'Active', '2020-03-12'),
        ('TMSL-M-06', 'Sneha Chakraborty', 'sneha.c@technomain.ac.in', 'Mechanical Engineering', '+91 98306 67890', 'Student', 'Active', '2024-01-15'),
        ('TMSL-M-07', 'Rahul Banerjee', 'rahul.b@technomain.ac.in', 'Civil Engineering', '+91 98307 78901', 'Student', 'Active', '2024-02-01'),
        ('TMSL-M-08', 'Debolina Bose', 'debolina.bose@technomain.ac.in', 'Computer Science', '+91 98308 89012', 'Student', 'Active', '2023-09-10'),
        ('TMSL-M-09', 'Arpan Sen', 'arpan.sen@technomain.ac.in', 'Information Technology', '+91 98309 90123', 'Student', 'Suspended', '2022-11-05'),
        ('TMSL-M-10', 'Dr. Suman Dutta', 'suman.dutta@technomain.ac.in', 'Computer Science', '+91 98310 01234', 'Faculty', 'Active', '2019-06-01')
    ]
    cur.executemany("""
        INSERT INTO members (id, name, email, department, phone, role, status, joined_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, members)

    issues = [
        ('ISS-501', 'TMSL-M-03', 'BK-1001', _shift(-20), _shift(-6), None),
        ('ISS-502', 'TMSL-M-04', 'BK-1006', _shift(-5), _shift(9), None),
        ('ISS-503', 'TMSL-M-06', 'BK-1008', _shift(-16), _shift(-2), None),
        ('ISS-504', 'TMSL-M-07', 'BK-1010', _shift(-3), _shift(11), None),
        ('ISS-505', 'TMSL-M-08', 'BK-1014', _shift(-40), _shift(-26), _shift(-21)),
        ('ISS-506', 'TMSL-M-05', 'BK-1003', _shift(-1), _shift(13), None)
    ]
    cur.executemany("""
        INSERT INTO issues (id, member_id, book_id, issue_date, due_date, return_date)
        VALUES (?, ?, ?, ?, ?, ?)
    """, issues)

    reservations = [
        ('RES-201', 'TMSL-M-04', 'BK-1002', _shift(-3), 'Pending'),
        ('RES-202', 'TMSL-M-06', 'BK-1006', _shift(-2), 'Pending'),
        ('RES-203', 'TMSL-M-08', 'BK-1014', _shift(-6), 'Approved'),
        ('RES-204', 'TMSL-M-03', 'BK-1010', _shift(-11), 'Completed'),
        ('RES-205', 'TMSL-M-07', 'BK-1005', _shift(-9), 'Cancelled')
    ]
    cur.executemany("""
        INSERT INTO reservations (id, member_id, book_id, date, status)
        VALUES (?, ?, ?, ?, ?)
    """, reservations)

    fines = [
        ('FN-801', 'ISS-501', 'TMSL-M-03', 'BK-1001', _shift(-6), None, 6, 30.0, 'Unpaid', None),
        ('FN-802', 'ISS-503', 'TMSL-M-06', 'BK-1008', _shift(-2), None, 2, 10.0, 'Unpaid', None),
        ('FN-803', 'ISS-505', 'TMSL-M-08', 'BK-1014', _shift(-26), _shift(-21), 5, 25.0, 'Paid', _shift(-21)),
        ('FN-804', None, 'TMSL-M-09', 'BK-1004', _shift(-80), _shift(-60), 20, 100.0, 'Unpaid', None),
        ('FN-805', None, 'TMSL-M-07', 'BK-1011', _shift(-100), _shift(-90), 10, 50.0, 'Paid', _shift(-90)),
        ('FN-806', None, 'TMSL-M-04', 'BK-1002', _shift(-90), _shift(-76), 14, 70.0, 'Paid', _shift(-76))
    ]
    cur.executemany("""
        INSERT INTO fines (id, issue_id, member_id, book_id, due_date, return_date, days_overdue, amount, status, paid_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, fines)

    now_ms = int(datetime.datetime.now().timestamp() * 1000)
    h = 3600000
    activities = [
        ('ACT-1', 'Arka Guha', 'Issued', 'Clean Code', now_ms - 1 * h, 'success'),
        ('ACT-2', 'Ananya Das', 'Returned', 'Database System Concepts', now_ms - 2 * h, 'info'),
        ('ACT-3', 'Sourav Roy', 'Reserved', 'Artificial Intelligence: A Modern Approach', now_ms - 20 * h, 'warning'),
        ('ACT-4', 'Arka Guha', 'Added Book', 'Cloud Computing: Concepts & Architecture', now_ms - 22 * h, 'success'),
        ('ACT-5', 'Priya Sharma', 'Paid Fine', 'The Pragmatic Programmer', now_ms - 48 * h, 'success'),
        ('ACT-6', 'Ananya Das', 'Cancelled Reservation', 'Computer Networks', now_ms - 72 * h, 'danger')
    ]
    cur.executemany("""
        INSERT INTO activities (id, user_name, action, book_title, ts, tone)
        VALUES (?, ?, ?, ?, ?, ?)
    """, activities)


# ==============================================================================
# Helper ID Generators & Logging
# ==============================================================================

def get_next_id(table: str, prefix: str, start_num: int = 1) -> str:
    """Generate the next sequential ID based on numeric portion of existing IDs."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(f"SELECT id FROM {table}")
    rows = cur.fetchall()
    conn.close()

    max_num = start_num - 1
    for r in rows:
        val = r["id"]
        digits = "".join(ch for ch in val if ch.isdigit())
        if digits:
            num = int(digits)
            if num > max_num:
                max_num = num
    next_num = max_num + 1

    if prefix.endswith("-") and "M-" in prefix:
        return f"{prefix}{next_num:02d}"
    return f"{prefix}{next_num}"

def log_activity(user_name: str, action: str, book_title: str, tone: str = 'info', conn: Optional[sqlite3.Connection] = None):
    """Log an activity event into the database."""
    should_close = False
    if conn is None:
        conn = get_db_connection()
        should_close = True

    try:
        act_id = get_next_id("activities", "ACT-", 1)
        now_ms = int(datetime.datetime.now().timestamp() * 1000)
        conn.execute("""
            INSERT INTO activities (id, user_name, action, book_title, ts, tone)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (act_id, user_name, action, book_title, now_ms, tone))
        if should_close:
            conn.commit()
    finally:
        if should_close:
            conn.close()


# ==============================================================================
# Dashboard & Reports Queries
# ==============================================================================

def get_dashboard_data() -> Dict[str, Any]:
    """Retrieve aggregated stats for the library dashboard."""
    conn = get_db_connection()
    cur = conn.cursor()

    today = _today()

    cur.execute("SELECT COUNT(*) as count, SUM(available_copies) as available, SUM(total_copies) as total FROM books")
    book_stats = cur.fetchone()

    cur.execute("SELECT COUNT(*) as count FROM members")
    member_count = cur.fetchone()["count"]

    cur.execute("SELECT COUNT(*) as count FROM issues WHERE return_date IS NULL")
    active_issues = cur.fetchone()["count"]

    cur.execute("SELECT COUNT(*) as count FROM issues WHERE return_date IS NULL AND due_date < ?", (today,))
    overdue_issues = cur.fetchone()["count"]

    cur.execute("SELECT COUNT(*) as count FROM reservations WHERE status = 'Pending'")
    pending_reservations = cur.fetchone()["count"]

    cur.execute("SELECT SUM(amount) as total_unpaid FROM fines WHERE status = 'Unpaid'")
    unpaid_fines = cur.fetchone()["total_unpaid"] or 0.0

    # Popular books (most issued)
    cur.execute("""
        SELECT id, title, author, category, available_copies, total_copies, rating, issue_count, cover_bg
        FROM books ORDER BY issue_count DESC LIMIT 4
    """)
    popular_books = [dict(r) for r in cur.fetchall()]

    # Recent activities (last 10)
    cur.execute("SELECT id, user_name, action, book_title, ts, tone FROM activities ORDER BY ts DESC LIMIT 10")
    recent_activities = [dict(r) for r in cur.fetchall()]

    conn.close()

    return {
        "kpi": {
            "total_titles": book_stats["count"] or 0,
            "available_copies": book_stats["available"] or 0,
            "total_copies": book_stats["total"] or 0,
            "total_members": member_count,
            "active_borrowings": active_issues,
            "overdue_books": overdue_issues,
            "pending_reservations": pending_reservations,
            "unpaid_fines": round(unpaid_fines, 2)
        },
        "popular_books": popular_books,
        "recent_activities": recent_activities
    }

def get_reports_data() -> Dict[str, Any]:
    """Calculate 6-month monthly circulation, category share, and fine analytics."""
    conn = get_db_connection()
    cur = conn.cursor()

    # Monthly circulation over last 6 months
    today = datetime.date.today()
    months = []
    for i in range(5, -1, -1):
        year = today.year
        month = today.month - i
        while month <= 0:
            month += 12
            year -= 1
        key = f"{year:04d}-{month:02d}"
        label = datetime.date(year, month, 1).strftime("%b %Y")
        months.append({"key": key, "label": label, "count": 0})

    cur.execute("SELECT issue_date FROM issues")
    for r in cur.fetchall():
        idate = r["issue_date"]
        for m in months:
            if idate.startswith(m["key"]):
                m["count"] += 1
                break

    # Category share
    cur.execute("""
        SELECT category, SUM(issue_count) as total_issues, COUNT(*) as titles_count
        FROM books GROUP BY category ORDER BY total_issues DESC
    """)
    categories = [dict(r) for r in cur.fetchall()]

    # Fine summaries
    cur.execute("""
        SELECT 
            SUM(CASE WHEN status = 'Paid' THEN amount ELSE 0 END) as collected,
            SUM(CASE WHEN status = 'Unpaid' THEN amount ELSE 0 END) as pending,
            COUNT(*) as total_records
        FROM fines
    """)
    fine_summary = dict(cur.fetchone())

    conn.close()
    return {
        "monthly_circulation": months,
        "category_share": categories,
        "fines_overview": {
            "collected": round(fine_summary["collected"] or 0, 2),
            "pending": round(fine_summary["pending"] or 0, 2),
            "total_records": fine_summary["total_records"]
        }
    }


# ==============================================================================
# Books CRUD
# ==============================================================================

def get_books(query: str = "", category: str = "", sort: str = "title") -> List[Dict[str, Any]]:
    """Retrieve books with optional search, category filter, and sorting."""
    conn = get_db_connection()
    cur = conn.cursor()

    sql = "SELECT * FROM books WHERE 1=1"
    params = []

    if query:
        q = f"%{query.strip().lower()}%"
        sql += " AND (LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(isbn) LIKE ? OR LOWER(id) LIKE ?)"
        params.extend([q, q, q, q])

    if category:
        sql += " AND category = ?"
        params.append(category)

    if sort == "author":
        sql += " ORDER BY author ASC"
    elif sort == "available":
        sql += " ORDER BY available_copies DESC, title ASC"
    elif sort == "popular":
        sql += " ORDER BY issue_count DESC"
    else:
        sql += " ORDER BY title ASC"

    cur.execute(sql, params)
    books = [dict(r) for r in cur.fetchall()]
    conn.close()
    return books

def get_book_by_id(book_id: str) -> Optional[Dict[str, Any]]:
    """Get single book details including active borrowers."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM books WHERE id = ?", (book_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        return None

    book = dict(row)

    # Active borrowings for this book
    cur.execute("""
        SELECT i.id, i.issue_date, i.due_date, m.id as member_id, m.name as member_name, m.email
        FROM issues i
        JOIN members m ON i.member_id = m.id
        WHERE i.book_id = ? AND i.return_date IS NULL
    """, (book_id,))
    book["active_issues"] = [dict(r) for r in cur.fetchall()]

    conn.close()
    return book

def add_book(data: Dict[str, Any], user_name: str = "Admin") -> Dict[str, Any]:
    """Add a new book to the catalog."""
    shelf_prefixes = {
        'Computer Science': 'CS', 'Information Technology': 'IT', 'Artificial Intelligence': 'AI',
        'Electronics & Communication': 'ECE', 'Electronics & Computer Science': 'ECS'
    }
    category = data.get("category", "Computer Science")
    shelf_prefix = shelf_prefixes.get(category, "GEN")
    book_id = get_next_id("books", "BK-", 1000)

    total_copies = int(data.get("total_copies", data.get("totalCopies", 5)))
    available_copies = int(data.get("available_copies", data.get("availableCopies", total_copies)))
    shelf = data.get("shelf") or f"{shelf_prefix}-01"
    year = int(data.get("year", datetime.date.today().year))
    publisher = data.get("publisher", "TMSL Press")
    cover_bg = data.get("cover_bg") or data.get("coverBg") or "#1e293b"

    conn = get_db_connection()
    try:
        conn.execute("""
            INSERT INTO books (id, title, author, category, isbn, publisher, year, shelf, total_copies, available_copies, rating, issue_count, cover_bg)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            book_id, data["title"].strip(), data["author"].strip(), category,
            data["isbn"].strip(), publisher, year, shelf, total_copies, available_copies,
            float(data.get("rating", 4.5)), 0, cover_bg
        ))
        log_activity(user_name, "Added Book", data["title"].strip(), "success", conn)
        conn.commit()
    finally:
        conn.close()

    return get_book_by_id(book_id)

def update_book(book_id: str, data: Dict[str, Any], user_name: str = "Admin") -> Optional[Dict[str, Any]]:
    """Update existing book record."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM books WHERE id = ?", (book_id,))
    existing = cur.fetchone()
    if not existing:
        conn.close()
        return None

    title = data.get("title", existing["title"]).strip()
    author = data.get("author", existing["author"]).strip()
    category = data.get("category", existing["category"])
    isbn = data.get("isbn", existing["isbn"]).strip()
    total_copies = int(data.get("total_copies", data.get("totalCopies", existing["total_copies"])))
    available_copies = int(data.get("available_copies", data.get("availableCopies", existing["available_copies"])))
    shelf = data.get("shelf", existing["shelf"]).strip()
    publisher = data.get("publisher", existing["publisher"])
    year = int(data.get("year", existing["year"]))

    if available_copies > total_copies:
        conn.close()
        raise ValueError("Available copies cannot exceed total copies.")

    try:
        cur.execute("""
            UPDATE books
            SET title = ?, author = ?, category = ?, isbn = ?, total_copies = ?, available_copies = ?, shelf = ?, publisher = ?, year = ?
            WHERE id = ?
        """, (title, author, category, isbn, total_copies, available_copies, shelf, publisher, year, book_id))
        log_activity(user_name, "Updated Book", title, "info", conn)
        conn.commit()
    finally:
        conn.close()

    return get_book_by_id(book_id)

def delete_book(book_id: str, user_name: str = "Admin") -> bool:
    """Delete a book from the catalog if there are no active borrowings."""
    conn = get_db_connection()
    cur = conn.cursor()

    cur.execute("SELECT title FROM books WHERE id = ?", (book_id,))
    book = cur.fetchone()
    if not book:
        conn.close()
        return False

    # Check for active issues
    cur.execute("SELECT COUNT(*) FROM issues WHERE book_id = ? AND return_date IS NULL", (book_id,))
    if cur.fetchone()[0] > 0:
        conn.close()
        raise ValueError("Cannot delete book while copies are currently issued to members.")

    try:
        cur.execute("DELETE FROM books WHERE id = ?", (book_id,))
        log_activity(user_name, "Deleted Book", book["title"], "danger", conn)
        conn.commit()
    finally:
        conn.close()

    return True


# ==============================================================================
# Members CRUD
# ==============================================================================

def get_members(query: str = "", role: str = "", status: str = "") -> List[Dict[str, Any]]:
    """Retrieve members with search and filter support."""
    conn = get_db_connection()
    cur = conn.cursor()

    sql = "SELECT * FROM members WHERE 1=1"
    params = []

    if query:
        q = f"%{query.strip().lower()}%"
        sql += " AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(id) LIKE ? OR LOWER(department) LIKE ?)"
        params.extend([q, q, q, q])

    if role:
        sql += " AND role = ?"
        params.append(role)

    if status:
        sql += " AND status = ?"
        params.append(status)

    sql += " ORDER BY id ASC"
    cur.execute(sql, params)
    members = [dict(r) for r in cur.fetchall()]
    conn.close()
    return members

def get_member_by_id(member_id: str) -> Optional[Dict[str, Any]]:
    """Retrieve single member details and borrowing history."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM members WHERE id = ?", (member_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        return None

    member = dict(row)

    # Active & past borrowings
    cur.execute("""
        SELECT i.id, i.issue_date, i.due_date, i.return_date, b.id as book_id, b.title as book_title
        FROM issues i
        JOIN books b ON i.book_id = b.id
        WHERE i.member_id = ?
        ORDER BY i.issue_date DESC
    """, (member_id,))
    member["borrowings"] = [dict(r) for r in cur.fetchall()]

    # Unpaid fines
    cur.execute("""
        SELECT f.id, f.due_date, f.days_overdue, f.amount, f.status, b.title as book_title
        FROM fines f
        JOIN books b ON f.book_id = b.id
        WHERE f.member_id = ? AND f.status = 'Unpaid'
    """, (member_id,))
    member["unpaid_fines"] = [dict(r) for r in cur.fetchall()]

    conn.close()
    return member

def add_member(data: Dict[str, Any], user_name: str = "Admin") -> Dict[str, Any]:
    """Register a new member."""
    member_id = get_next_id("members", "TMSL-M-", 1)
    conn = get_db_connection()
    try:
        conn.execute("""
            INSERT INTO members (id, name, email, department, phone, role, status, joined_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            member_id, data["name"].strip(), data["email"].strip().lower(),
            data["department"].strip(), data["phone"].strip(),
            data.get("role", "Student"), "Active", _today()
        ))
        log_activity(user_name, "Registered Member", f"{data['name']} ({member_id})", "success", conn)
        conn.commit()
    finally:
        conn.close()

    return get_member_by_id(member_id)

def update_member(member_id: str, data: Dict[str, Any], user_name: str = "Admin") -> Optional[Dict[str, Any]]:
    """Update member profile."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM members WHERE id = ?", (member_id,))
    existing = cur.fetchone()
    if not existing:
        conn.close()
        return None

    name = data.get("name", existing["name"]).strip()
    phone = data.get("phone", existing["phone"]).strip()
    department = data.get("department", existing["department"]).strip()
    role = data.get("role", existing["role"])
    status = data.get("status", existing["status"])

    try:
        cur.execute("""
            UPDATE members
            SET name = ?, phone = ?, department = ?, role = ?, status = ?
            WHERE id = ?
        """, (name, phone, department, role, status, member_id))
        log_activity(user_name, "Updated Member", name, "info", conn)
        conn.commit()
    finally:
        conn.close()

    return get_member_by_id(member_id)


# ==============================================================================
# Circulation: Issues & Returns
# ==============================================================================

def get_issues(status_filter: str = "", member_id: str = "") -> List[Dict[str, Any]]:
    """Retrieve circulation records with member and book joins."""
    conn = get_db_connection()
    cur = conn.cursor()

    sql = """
        SELECT i.id, i.member_id, i.book_id, i.issue_date, i.due_date, i.return_date,
               m.name as member_name, m.email as member_email,
               b.title as book_title, b.author as book_author
        FROM issues i
        JOIN members m ON i.member_id = m.id
        JOIN books b ON i.book_id = b.id
        WHERE 1=1
    """
    params = []
    today = _today()

    if member_id:
        sql += " AND i.member_id = ?"
        params.append(member_id)

    if status_filter == "Returned":
        sql += " AND i.return_date IS NOT NULL"
    elif status_filter == "Overdue":
        sql += " AND i.return_date IS NULL AND i.due_date < ?"
        params.append(today)
    elif status_filter == "Issued":
        sql += " AND i.return_date IS NULL AND i.due_date >= ?"
        params.append(today)

    sql += " ORDER BY i.created_at DESC"
    cur.execute(sql, params)
    issues = [dict(r) for r in cur.fetchall()]
    conn.close()
    return issues

def issue_book(member_id: str, book_id: str, due_date: str, user_name: str = "Admin") -> Dict[str, Any]:
    """Issue a book copy to a member inside a strict database transaction."""
    conn = get_db_connection()
    cur = conn.cursor()

    try:
        # Validate member
        cur.execute("SELECT id, name, status FROM members WHERE id = ?", (member_id,))
        member = cur.fetchone()
        if not member:
            raise ValueError(f"Member '{member_id}' not found.")
        if member["status"] != "Active":
            raise ValueError(f"Member '{member['name']}' is {member['status']} and cannot borrow books.")

        # Validate book
        cur.execute("SELECT id, title, available_copies, total_copies FROM books WHERE id = ?", (book_id,))
        book = cur.fetchone()
        if not book:
            raise ValueError(f"Book '{book_id}' not found.")
        if book["available_copies"] <= 0:
            raise ValueError(f"Book '{book['title']}' is currently out of stock.")

        # Check existing active issue
        cur.execute("""
            SELECT id FROM issues WHERE member_id = ? AND book_id = ? AND return_date IS NULL
        """, (member_id, book_id))
        if cur.fetchone():
            raise ValueError(f"{member['name']} already currently holds an unreturned copy of '{book['title']}'.")

        # Validate due date
        today = _today()
        if not due_date or due_date <= today:
            raise ValueError("Due date must be a date after today.")

        issue_id = get_next_id("issues", "ISS-", 500)

        # Decrement available copies & increment issue_count
        cur.execute("""
            UPDATE books
            SET available_copies = available_copies - 1, issue_count = issue_count + 1
            WHERE id = ?
        """, (book_id,))

        # Create issue record
        cur.execute("""
            INSERT INTO issues (id, member_id, book_id, issue_date, due_date, return_date)
            VALUES (?, ?, ?, ?, ?, NULL)
        """, (issue_id, member_id, book_id, today, due_date))

        # Fulfill pending reservation if one exists
        cur.execute("""
            UPDATE reservations
            SET status = 'Completed'
            WHERE member_id = ? AND book_id = ? AND status IN ('Pending', 'Approved')
        """, (member_id, book_id))

        log_activity(user_name, "Issued", book["title"], "success", conn)
        conn.commit()

        # Fetch created issue
        cur.execute("""
            SELECT i.*, m.name as member_name, b.title as book_title
            FROM issues i
            JOIN members m ON i.member_id = m.id
            JOIN books b ON i.book_id = b.id
            WHERE i.id = ?
        """, (issue_id,))
        created = dict(cur.fetchone())
        return created

    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def return_book(issue_id: str, user_name: str = "Admin") -> Dict[str, Any]:
    """Process a book return and calculate any overdue penalties."""
    conn = get_db_connection()
    cur = conn.cursor()

    try:
        cur.execute("SELECT * FROM issues WHERE id = ?", (issue_id,))
        iss = cur.fetchone()
        if not iss:
            raise ValueError("Circulation record not found.")
        if iss["return_date"] is not None:
            raise ValueError("This book has already been returned.")

        today = _today()
        book_id = iss["book_id"]
        member_id = iss["member_id"]
        due_date = iss["due_date"]

        # Mark returned
        cur.execute("UPDATE issues SET return_date = ? WHERE id = ?", (today, issue_id))

        # Restore available copies
        cur.execute("""
            UPDATE books 
            SET available_copies = MIN(total_copies, available_copies + 1)
            WHERE id = ?
        """, (book_id,))

        cur.execute("SELECT title FROM books WHERE id = ?", (book_id,))
        book_row = cur.fetchone()
        book_title = book_row["title"] if book_row else "Book"

        # Check fine
        due_dt = datetime.date.fromisoformat(due_date)
        today_dt = datetime.date.fromisoformat(today)
        days_late = (today_dt - due_dt).days

        fine_record = None
        if days_late > 0:
            cur.execute("SELECT value FROM settings WHERE key = 'fine_per_day'")
            setting_row = cur.fetchone()
            rate = float(setting_row["value"]) if setting_row else 5.0
            fine_amount = round(days_late * rate, 2)
            fine_id = get_next_id("fines", "FN-", 800)

            cur.execute("""
                INSERT INTO fines (id, issue_id, member_id, book_id, due_date, return_date, days_overdue, amount, status, paid_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Unpaid', NULL)
            """, (fine_id, issue_id, member_id, book_id, due_date, today, days_late, fine_amount))

            fine_record = {
                "id": fine_id,
                "days_overdue": days_late,
                "amount": fine_amount,
                "status": "Unpaid"
            }

        log_activity(user_name, "Returned", book_title, "info", conn)
        conn.commit()

        return {
            "issue_id": issue_id,
            "return_date": today,
            "fine": fine_record
        }

    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ==============================================================================
# Reservations
# ==============================================================================

def get_reservations() -> List[Dict[str, Any]]:
    """Retrieve reservations with member and book details."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("""
        SELECT r.id, r.member_id, r.book_id, r.date, r.status,
               m.name as member_name, m.email as member_email,
               b.title as book_title, b.available_copies
        FROM reservations r
        JOIN members m ON r.member_id = m.id
        JOIN books b ON r.book_id = b.id
        ORDER BY r.created_at DESC
    """)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows

def add_reservation(member_id: str, book_id: str, user_name: str = "Student") -> Dict[str, Any]:
    """Create a new book reservation request."""
    conn = get_db_connection()
    cur = conn.cursor()

    try:
        cur.execute("SELECT id, name FROM members WHERE id = ?", (member_id,))
        member = cur.fetchone()
        if not member:
            raise ValueError("Member not found.")

        cur.execute("SELECT id, title FROM books WHERE id = ?", (book_id,))
        book = cur.fetchone()
        if not book:
            raise ValueError("Book not found.")

        res_id = get_next_id("reservations", "RES-", 200)
        today = _today()

        cur.execute("""
            INSERT INTO reservations (id, member_id, book_id, date, status)
            VALUES (?, ?, ?, ?, 'Pending')
        """, (res_id, member_id, book_id, today))

        log_activity(user_name, "Reserved", book["title"], "warning", conn)
        conn.commit()

        return {
            "id": res_id,
            "member_id": member_id,
            "book_id": book_id,
            "member_name": member["name"],
            "book_title": book["title"],
            "date": today,
            "status": "Pending"
        }
    finally:
        conn.close()

def update_reservation_status(res_id: str, status: str, user_name: str = "Admin") -> bool:
    """Update reservation status (Approved, Cancelled, Completed)."""
    if status not in ('Pending', 'Approved', 'Completed', 'Cancelled'):
        raise ValueError("Invalid status value.")

    conn = get_db_connection()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT r.id, b.title as book_title FROM reservations r
            JOIN books b ON r.book_id = b.id
            WHERE r.id = ?
        """, (res_id,))
        row = cur.fetchone()
        if not row:
            conn.close()
            return False

        cur.execute("UPDATE reservations SET status = ? WHERE id = ?", (status, res_id))
        tone = "success" if status == "Approved" else ("danger" if status == "Cancelled" else "info")
        log_activity(user_name, f"Reservation {status}", row["book_title"], tone, conn)
        conn.commit()
        return True
    finally:
        conn.close()


# ==============================================================================
# Fines
# ==============================================================================

def get_fines() -> List[Dict[str, Any]]:
    """Retrieve all fine records."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("""
        SELECT f.id, f.member_id, f.book_id, f.issue_id, f.due_date, f.return_date,
               f.days_overdue, f.amount, f.status, f.paid_date,
               m.name as member_name, b.title as book_title
        FROM fines f
        JOIN members m ON f.member_id = m.id
        JOIN books b ON f.book_id = b.id
        ORDER BY f.created_at DESC
    """)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows

def pay_fine(fine_id: str, user_name: str = "Admin") -> bool:
    """Mark a fine penalty as Paid."""
    conn = get_db_connection()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT f.id, f.status, b.title as book_title
            FROM fines f
            JOIN books b ON f.book_id = b.id
            WHERE f.id = ?
        """, (fine_id,))
        row = cur.fetchone()
        if not row:
            conn.close()
            return False
        if row["status"] == "Paid":
            conn.close()
            return True

        today = _today()
        cur.execute("UPDATE fines SET status = 'Paid', paid_date = ? WHERE id = ?", (today, fine_id))
        log_activity(user_name, "Paid Fine", row["book_title"], "success", conn)
        conn.commit()
        return True
    finally:
        conn.close()


# ==============================================================================
# Settings & Data Export / Reset
# ==============================================================================

def get_settings() -> Dict[str, str]:
    """Retrieve system configuration settings."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT key, value FROM settings")
    settings = {r["key"]: r["value"] for r in cur.fetchall()}
    conn.close()
    return settings

def update_settings(updates: Dict[str, str]) -> Dict[str, str]:
    """Update settings keys."""
    conn = get_db_connection()
    cur = conn.cursor()
    for k, v in updates.items():
        cur.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, str(v)))
    conn.commit()
    conn.close()
    return get_settings()

def export_all() -> Dict[str, Any]:
    """Export complete database content as a structured JSON object."""
    conn = get_db_connection()
    cur = conn.cursor()

    tables = ["books", "members", "issues", "reservations", "fines", "activities", "settings"]
    data = {"exported_at": datetime.datetime.now().isoformat()}

    for tbl in tables:
        cur.execute(f"SELECT * FROM {tbl}")
        data[tbl] = [dict(r) for r in cur.fetchall()]

    conn.close()
    return data

def reset_db_to_seed():
    """Reset the database back to clean original demo data."""
    init_db(force_reset=True)
