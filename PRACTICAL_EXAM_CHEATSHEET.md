# 🎓 ShelfWise — Practical Exam & Viva Cheatsheet

Everything you need to demonstrate the project, explain the architecture, and answer database questions with 100% confidence.

---

## ⚡ 1. The 10-Second Setup on the Exam PC / Laptop

### If using your own laptop:
1. Double-click **`run.bat`** (or run `python server.py 8000`).
2. Open **`http://localhost:8000`** in your browser.
3. Open a second terminal window and double-click **`view_db.bat`** (or `python view_db.py`).

### If using a College Lab PC:
1. Copy the entire folder `library management2` to a **Pen Drive / USB stick**.
2. Plug it into the lab PC.
3. Double-click **`run.bat`**. (Python is the only prerequisite; no `npm`, no `pip install` required!).

---

## 📱 2. The "Mobile Hotspot / Multi-Device" Flex (Teacher Favorite)

You can allow your teacher to test your project **directly on their own smartphone or laptop**:

1. Turn on your phone's **Mobile Hotspot** and connect your laptop to it.
2. Start the server: `python server.py 8000`.
3. Notice the console output shows your **Network URL**:
   ```text
   Local Access:   http://localhost:8000
   Network Access: http://192.168.43.12:8000 (Same Wi-Fi / Hotspot)
   ```
4. Connect your teacher's phone/laptop to the same hotspot and tell them:
   > *"Sir, open `http://192.168.43.12:8000` on your phone."*
5. When they issue or return a book from their phone, it saves instantly into SQLite on your laptop!

---

## 🌐 3. Want a Public Online URL? (2 Free & Instant Methods)

If your teacher explicitly requires a live public link (`https://...`):

### Option A: Instant Live Tunnel (Takes 30 seconds, zero setup)
Keep `python server.py 8000` running, open another terminal and run:
```bash
npx localtunnel --port 8000
```
or with Cloudflare Tunnel (no account required):
```bash
winget install --id Cloudflare.cloudflared -e
cloudflared tunnel --url http://localhost:8000
```
It gives you an instant public HTTPS URL like `https://shelfwise-demo.loca.lt` that works anywhere in the world!

### Option B: Free Cloud Hosting on Render.com (Permanent URL)
1. Push your folder to a GitHub repository.
2. Go to [Render.com](https://render.com) (free signup).
3. Click **New + ➔ Web Service** ➔ Connect your GitHub repo.
4. Set:
   - **Environment**: `Python 3`
   - **Build Command**: `python -c "import database; database.init_db()"`
   - **Start Command**: `python server.py`
5. Click **Create Web Service**. Within 2 minutes you get a live `https://shelfwise-xxxx.onrender.com` URL!

---

## 🎤 4. The 3-Minute Practical Exam Demonstration Script

Follow this structured script when your teacher walks up to your desk:

### Step 1: High-Level Pitch (30 seconds)
> *"Good morning/afternoon, Sir. I have developed **ShelfWise**, a full-fledged Library Management System built on a 3-tier architecture: a modern responsive frontend, a multi-threaded Python REST API backend, and an ACID-compliant relational SQLite database (`library.db`)."*

### Step 2: Live Action & Realtime Database Write (1 minute)
> *"To demonstrate that this is not a cosmetic frontend, I have split my screen: on the left is the web dashboard, and on the right is our SQLite database monitor running in live watch mode."*
1. Show terminal running `view_db.py` in **Watch Mode (Option 7)**.
2. In the browser, click **"Issue Book"**: pick Sourav Roy and book *Database System Concepts*.
3. Show the teacher the terminal flash with:  
   `[DB COMMIT] Arka Guha performed 'Issued' on 'Database System Concepts'`.
4. Point to the UI: the available stock decremented from 7 to 6 in real time.

### Step 3: Overdue Fine Calculation (45 seconds)
> *"Our system automatically enforces business logic. When an overdue book is returned, the backend calculates the difference between `due_date` and today's date, multiplies it by the fine rate defined in the database settings table, and commits an unpaid fine record."*
1. Go to **Circulation** ➔ click **"Return Book"** on `ISS-501` (which is overdue).
2. Show the warning toast with the calculated penalty.
3. Switch to **Fines Management** ➔ show the newly generated unpaid fine ➔ click **"Mark Paid"**.

### Step 4: Show the Relational Database Tables (45 seconds)
> *"Let me show you the database tables and query results directly."*
1. In `view_db.py`, press `[1]` to show the `books` catalog table.
2. Press `[2]` to show the `issues` circulation table.
3. Press `[8]` to run any SQL query your teacher asks for.

---

## 🧠 5. Top 10 SQL Queries Teachers Ask During Vivas

Teachers love asking students to write or run SQL queries. Here are the top queries ready to run:

### Query 1: Display all books that are currently out of stock
```sql
SELECT id, title, author, category, available_copies, total_copies 
FROM books 
WHERE available_copies = 0;
```

### Query 2: Find all active (unreturned) book borrowings with member names
```sql
SELECT i.id AS issue_id, m.name AS member_name, b.title AS book_title, i.issue_date, i.due_date 
FROM issues i
JOIN members m ON i.member_id = m.id
JOIN books b ON i.book_id = b.id
WHERE i.return_date IS NULL;
```

### Query 3: Find all overdue borrowings (due date before today)
```sql
SELECT i.id, m.name, b.title, i.due_date 
FROM issues i
JOIN members m ON i.member_id = m.id
JOIN books b ON i.book_id = b.id
WHERE i.return_date IS NULL AND i.due_date < date('now');
```

### Query 4: Total fine collected vs total fine pending
```sql
SELECT 
    SUM(CASE WHEN status = 'Paid' THEN amount ELSE 0 END) AS total_collected,
    SUM(CASE WHEN status = 'Unpaid' THEN amount ELSE 0 END) AS total_pending
FROM fines;
```

### Query 5: Count of books per category
```sql
SELECT category, COUNT(*) AS title_count, SUM(total_copies) AS total_physical_books 
FROM books 
GROUP BY category 
ORDER BY total_physical_books DESC;
```

### Query 6: Find top 3 most popular books by issue count
```sql
SELECT id, title, author, issue_count 
FROM books 
ORDER BY issue_count DESC 
LIMIT 3;
```

### Query 7: List members with suspended accounts
```sql
SELECT id, name, email, department, role, status 
FROM members 
WHERE status = 'Suspended';
```

### Query 8: Find all pending book reservation requests
```sql
SELECT r.id, m.name AS member_name, b.title AS book_title, r.date, r.status 
FROM reservations r
JOIN members m ON r.member_id = m.id
JOIN books b ON r.book_id = b.id
WHERE r.status = 'Pending';
```

### Query 9: Full borrowing history of a specific member
```sql
SELECT i.id, b.title, i.issue_date, i.due_date, COALESCE(i.return_date, 'Active') AS return_status
FROM issues i
JOIN books b ON i.book_id = b.id
WHERE i.member_id = 'TMSL-M-03';
```

### Query 10: Verify Foreign Key Constraints are active
```sql
PRAGMA foreign_keys;
```
*(Returns `1`, proving relational integrity enforcement).*

---

## 🛡️ 6. Common Viva Questions & Your Answers

| Question | Your Confident Answer |
|---|---|
| **"Which database are you using and where is it stored?"** | *"We use SQLite 3. The database is stored locally as `library.db`. SQLite was chosen because it is serverless, zero-configuration, ACID-compliant, and fully integrated with Python's standard library."* |
| **"How do frontend and backend communicate?"** | *"Via a RESTful API over HTTP using JSON payloads. The frontend `app.js` issues asynchronous `fetch()` requests (GET, POST, PUT, PATCH, DELETE) to endpoints managed by `server.py`."* |
| **"How do you prevent issuing a book if 0 copies are left?"** | *"Inside `database.py`, in `issue_book()`, we check `available_copies <= 0` and raise an error before the transaction begins. If available, we decrement `available_copies` and insert into `issues` within a single atomic SQLite transaction."* |
| **"How are fines calculated?"** | *"When `return_book()` is called, the backend compares `due_date` with the return date. If late, overdue days are multiplied by the rate fetched from the `settings` table (`fine_per_day`), and a new row is automatically committed to `fines`."* |
| **"How do you prevent SQL Injection?"** | *"All database queries in `database.py` use parameterized queries with question mark placeholders `?` rather than string formatting or concatenation."* |
