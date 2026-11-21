# 📚 ShelfWise — Full-Fledged Library Management System

A full-fledged, multi-tier **Library Management System** built with a **Python REST backend**, **SQLite relational database**, and a modern **responsive web dashboard**.

---

## 🌟 Key Highlights & Capabilities

- **Relational SQLite Database (`library.db`)**: Complete ACID-compliant relational schema covering books, members, issues, reservations, fines, activities, and settings with foreign keys, checks, and performance indexes.
- **Multi-threaded Python REST API Server (`server.py`)**: Built using Python's standard library (`http.server` & `socketserver`) with **zero third-party dependencies required**.
- **Realtime Frontend Client (`app.js`)**: Asynchronous, optimistic UI communicating via REST API (`fetch`), with live status indicators, toasts, quick search, and dark/light themes.
- **Automated Fine Calculation**: Dynamic late fee calculation (`₹5/day` configurable in settings) triggered automatically whenever an overdue book is returned.
- **Reservation Workflow**: Complete lifecycle management (Pending ➔ Approved ➔ Fulfilled / Cancelled).
- **Member Management**: Track member history, active borrowings, and unpaid fines.
- **Interactive Reports & Analytics**: Dynamic monthly circulation volume bars and category distribution chart.
- **Database Backup & Reset**: One-click full JSON database export and demo re-seed.

---

## 🏗️ System Architecture

```mermaid
graph TD
    Client["Browser Frontend (HTML5 / CSS3 / Vanilla JS)"]
    Server["Python HTTP & REST Server (server.py:8000)"]
    DB[(SQLite Database - library.db)]

    Client -->|HTTP GET / POST / PUT / PATCH / DELETE| Server
    Server -->|Static Files: index.html, styles.css, app.js| Client
    Server -->|SQL Queries & Transactions via database.py| DB
    DB -->|Relational Data & Result Sets| Server
    Server -->|JSON REST Responses| Client
```

---

## 🗄️ Database Schema & Entities

The SQLite database (`library.db`) maintains complete relational integrity with foreign keys enabled (`PRAGMA foreign_keys = ON;`).

```mermaid
erDiagram
    MEMBERS ||--o{ ISSUES : borrows
    BOOKS ||--o{ ISSUES : "issued in"
    MEMBERS ||--o{ RESERVATIONS : places
    BOOKS ||--o{ RESERVATIONS : "reserved for"
    MEMBERS ||--o{ FINES : owes
    BOOKS ||--o{ FINES : "incurred on"
    ISSUES ||--o| FINES : "generates"

    BOOKS {
        text id PK "e.g. BK-1001"
        text title
        text author
        text category
        text isbn UK
        text publisher
        int year
        text shelf
        int total_copies
        int available_copies
        real rating
        int issue_count
        text cover_bg
        timestamp created_at
    }

    MEMBERS {
        text id PK "e.g. TMSL-M-01"
        text name
        text email UK
        text department
        text phone
        text role "Admin | Librarian | Faculty | Student"
        text status "Active | Suspended"
        text joined_date
        timestamp created_at
    }

    ISSUES {
        text id PK "e.g. ISS-501"
        text member_id FK
        text book_id FK
        text issue_date
        text due_date
        text return_date
        timestamp created_at
    }

    RESERVATIONS {
        text id PK "e.g. RES-201"
        text member_id FK
        text book_id FK
        text date
        text status "Pending | Approved | Completed | Cancelled"
        timestamp created_at
    }

    FINES {
        text id PK "e.g. FN-801"
        text issue_id FK
        text member_id FK
        text book_id FK
        text due_date
        text return_date
        int days_overdue
        real amount
        text status "Unpaid | Paid"
        text paid_date
        timestamp created_at
    }

    ACTIVITIES {
        text id PK "e.g. ACT-1"
        text user_name
        text action
        text book_title
        int ts
        text tone
    }

    SETTINGS {
        text key PK
        text value
    }
```

---

## 🚀 How to Run

### Option 1: Double-Click Launcher (Windows)
Simply double-click **`run.bat`**.  
It will automatically:
1. Verify Python 3.
2. Initialize and verify `library.db`.
3. Launch the web server on `http://localhost:8000`.
4. Open your default web browser to the dashboard.

### Option 2: PowerShell
```powershell
.\run.ps1
```

### Option 3: Python Command Line
```bash
python server.py 8000
```
Then open [http://localhost:8000](http://localhost:8000) in any web browser.

---

## 🔌 REST API Documentation

Base URL: `http://localhost:8000/api`

### 1. System & Health
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check, SQLite version, file size, live record counts |
| `GET` | `/api/dashboard` | Dashboard KPIs, popular books, and recent system activities |
| `GET` | `/api/reports` | 6-month monthly circulation volume, category share, and fine analytics |
| `GET` | `/api/export` | Complete JSON database export of all tables |
| `POST` | `/api/reset` | Resets the SQLite database to clean original demo seed data |

### 2. Books Catalog
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/books?q=...&category=...&sort=...` | List books with search, filtering, and sorting |
| `GET` | `/api/books/<id>` | Single book record including active borrowers |
| `POST` | `/api/books` | Add new book to catalog (JSON body: `title`, `author`, `isbn`, `category`, `totalCopies`) |
| `PUT` | `/api/books/<id>` | Update book details |
| `DELETE` | `/api/books/<id>` | Delete book (blocked if copies are currently issued) |

### 3. Members
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/members?q=...&role=...` | List registered campus members |
| `GET` | `/api/members/<id>` | Member profile, borrowing history, and unpaid penalties |
| `POST` | `/api/members` | Register new member (JSON body: `name`, `email`, `department`, `phone`, `role`) |
| `PUT` | `/api/members/<id>` | Update member details or suspend/activate status |

### 4. Circulation (Issues & Returns)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/issues?status=...&member_id=...` | List circulation records |
| `POST` | `/api/issues` | Issue book copy to member (decrements stock, validates membership) |
| `POST` | `/api/issues/<id>/return` | Return book copy (restores stock, computes late fines automatically) |

### 5. Reservations
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/reservations` | List all book reservation requests |
| `POST` | `/api/reservations` | Create reservation (`memberId`, `bookId`) |
| `PATCH` | `/api/reservations/<id>` | Update status (`Approved`, `Cancelled`, `Completed`) |

### 6. Fines & Penalties
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/fines` | List overdue penalties and payment records |
| `POST` | `/api/fines/<id>/pay` | Record fine as `Paid` |

### 7. System Settings
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/settings` | Read fine rate, loan period, and library configurations |
| `POST` | `/api/settings` | Update policy rules |

---

## 📁 File Structure

```text
library management2/
├── index.html        # Modern dashboard UI with topbar, sidebar, modal dialogs, search overlay
├── styles.css        # Editorial navy/amber styling, responsive layout, dark/light themes
├── app.js            # Asynchronous frontend client connecting to Python REST API
├── database.py       # SQLite connection manager, schema migrations, seed data, queries
├── server.py         # Multi-threaded Python HTTP & REST API server
├── library.db        # SQLite database file (created automatically)
├── run.bat           # 1-click Windows Batch launcher
├── run.ps1           # 1-click PowerShell launcher
└── README.md         # Comprehensive documentation & API reference
```

---

## 🔒 Security & Data Integrity

- **ACID Transactions**: Issue and return operations execute inside atomic SQLite transactions to prevent race conditions or mismatched copy counts.
- **Path Traversal Protection**: Static file handler safely resolves paths relative to the project directory only.
- **Input Sanitization**: Proper parameterized SQL queries (`?`) prevent SQL injection attacks.
- **XSS Escaping**: Frontend sanitizes all dynamic user text with HTML entity escaping (`esc`).
