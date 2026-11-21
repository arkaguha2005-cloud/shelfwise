(function () {
  'use strict';

  /* =====================================================================
     1. HELPERS & UTILITIES
     ===================================================================== */
  const $ = (id) => document.getElementById(id);
  const DAY = 86400000;

  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const shift = (days) => iso(new Date(Date.now() + days * DAY));
  const money = (n) => `₹${parseFloat(n || 0).toFixed(0)}`;
  const fmtDate = (s) => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
  const ago = (ts) => {
    const mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hr ago`;
    const d = Math.floor(hrs / 24);
    return d === 1 ? 'Yesterday' : `${d} days ago`;
  };
  const icon = (name, size) => `<svg class="ic"${size ? ` style="width:${size}px;height:${size}px"` : ''}><use href="#i-${name}"/></svg>`;

  const CATEGORIES = [
    'Computer Science', 'Information Technology', 'Artificial Intelligence',
    'Electronics & Communication', 'Electronics & Computer Science'
  ];
  const ROLES = ['Admin', 'Librarian', 'Faculty', 'Student'];
  const THEME_KEY = 'shelfwise_theme';
  const USER_KEY = 'shelfwise_user_id';

  /* =====================================================================
     2. REST API CLIENT
     ===================================================================== */
  const isFileProtocol = window.location.protocol === 'file:';
  const API_BASE = (isFileProtocol || (window.location.port !== '8000' && !window.location.port))
    ? 'http://127.0.0.1:8000/api'
    : '/api';

  const api = {
    async request(endpoint, options = {}) {
      const url = `${API_BASE}${endpoint}`;
      const headers = {
        'Accept': 'application/json',
        ...(options.headers || {})
      };
      if (options.body && typeof options.body === 'object') {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(options.body);
      }

      try {
        const res = await fetch(url, { ...options, headers });
        if (!res.ok) {
          let errMsg = `Server returned ${res.status}`;
          try {
            const errData = await res.json();
            if (errData && errData.error) errMsg = errData.error;
          } catch (_) {}
          throw new Error(errMsg);
        }
        setDbStatus(true);
        if (res.status === 204) return null;
        return await res.json();
      } catch (err) {
        if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
          setDbStatus(false);
          throw new Error('Cannot reach backend server. Please verify run.bat or python server.py is running.');
        }
        throw err;
      }
    },
    get(endpoint) { return this.request(endpoint, { method: 'GET' }); },
    post(endpoint, body) { return this.request(endpoint, { method: 'POST', body }); },
    put(endpoint, body) { return this.request(endpoint, { method: 'PUT', body }); },
    patch(endpoint, body) { return this.request(endpoint, { method: 'PATCH', body }); },
    delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
  };

  function setDbStatus(connected, extraText) {
    const badge = $('db-badge');
    const text = $('db-status-text');
    if (!badge || !text) return;
    if (connected) {
      badge.className = 'db-badge';
      text.textContent = extraText || 'SQLite Connected';
      badge.title = 'Database: Connected (SQLite)';
    } else {
      badge.className = 'db-badge offline';
      text.textContent = extraText || 'Server Offline';
      badge.title = 'Click to see how to start the backend server';
    }
  }

  /* =====================================================================
     3. APP STATE
     ===================================================================== */
  const state = {
    books: [],
    members: [],
    issues: [],
    reservations: [],
    fines: [],
    activities: [],
    kpi: {},
    settings: {},
    userId: 'TMSL-M-01',
    section: 'dashboard',
    alertsSeen: false,
    loading: false,
    healthInfo: null
  };

  const user = () => state.members.find((m) => m.id === state.userId) || state.members[0] || { id: 'TMSL-M-01', name: 'Arka Guha', role: 'Admin' };
  const memberOf = (id) => state.members.find((m) => m.id === id);
  const bookOf = (id) => state.books.find((b) => b.id === id);
  const initials = (name) => (name || 'AG').replace(/^Dr\.\s*/, '').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const issueStatus = (iss) => iss.return_date || iss.returnDate ? 'Returned' : ((iss.due_date || iss.dueDate) < today() ? 'Overdue' : 'Issued');

  /* =====================================================================
     4. DATA SYNCHRONIZATION WITH BACKEND
     ===================================================================== */
  async function loadInitialData(retryCount = 0) {
    try {
      state.loading = true;
      const [dash, books, members, issues, reservations, fines, settings] = await Promise.all([
        api.get('/dashboard'),
        api.get('/books?sort=title'),
        api.get('/members'),
        api.get('/issues'),
        api.get('/reservations'),
        api.get('/fines'),
        api.get('/settings')
      ]);

      state.kpi = dash.kpi || {};
      state.activities = dash.recent_activities || [];
      state.books = books || [];
      state.members = members || [];
      state.issues = issues || [];
      state.reservations = reservations || [];
      state.fines = fines || [];
      state.settings = settings || {};

      const savedUser = localStorage.getItem(USER_KEY);
      if (savedUser && state.members.some((m) => m.id === savedUser)) {
        state.userId = savedUser;
      } else if (state.members.length) {
        state.userId = state.members[0].id;
      }
      setDbStatus(true);
    } catch (err) {
      if (retryCount < 2) {
        // Automatically retry after 1.2s in case python server was just launching
        setDbStatus(false, 'Connecting...');
        setTimeout(() => loadInitialData(retryCount + 1), 1200);
        return;
      }
      setDbStatus(false);
      toast(isFileProtocol
        ? 'Opened directly from file. Make sure run.bat is running and open http://localhost:8000'
        : 'Cannot reach backend server. Please make sure run.bat is running in the background.',
        'error', 'Server Offline');
    } finally {
      state.loading = false;
      render();
    }
  }

  async function refreshDashboard() {
    try {
      const dash = await api.get('/dashboard');
      state.kpi = dash.kpi || {};
      state.activities = dash.recent_activities || [];
    } catch (_) {}
  }

  /* =====================================================================
     5. TOASTS & DIALOGS
     ===================================================================== */
  function toast(message, type, title) {
    const el = document.createElement('div');
    el.className = `toast ${type || 'info'}`;
    el.innerHTML = `<b>${esc(title || (type === 'error' ? 'Error' : type === 'success' ? 'Success' : 'Notice'))}</b><span>${esc(message)}</span>`;
    $('toasts').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4000);
  }

  let dialogReturnFocus = null;
  const dialog = {
    open(title, bodyHtml, footHtml) {
      $('dialog-title').textContent = title;
      $('dialog-body').innerHTML = bodyHtml;
      $('dialog-foot').innerHTML = footHtml || '';
      dialogReturnFocus = document.activeElement;
      $('dialog-overlay').classList.add('open');
      $('dialog-overlay').setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      const first = $('dialog-body').querySelector('input, select');
      if (first) first.focus();
    },
    close() {
      $('dialog-overlay').classList.remove('open');
      $('dialog-overlay').setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (dialogReturnFocus && dialogReturnFocus.focus) dialogReturnFocus.focus();
    }
  };

  const cancelBtn = '<button class="btn btn-outline" data-act="close-dialog">Cancel</button>';

  /* =====================================================================
     6. VIEWS
     ===================================================================== */
  const pillFor = {
    issue: { Returned: 'pill-mute', Overdue: 'pill-bad', Issued: 'pill-info' },
    res: { Pending: 'pill-warn', Approved: 'pill-ok', Completed: 'pill-info', Cancelled: 'pill-mute' }
  };

  const categoryOptions = (selected, withAll) =>
    (withAll ? '<option value="">All Categories</option>' : '') +
    CATEGORIES.map((c) => `<option value="${esc(c)}"${c === selected ? ' selected' : ''}>${esc(c)}</option>`).join('');

  function bookRows(list) {
    if (!list.length) return '<tr><td colspan="8" class="empty">No books found matching criteria.</td></tr>';
    return list.map((b) => {
      const avail = b.available_copies !== undefined ? b.available_copies : b.availableCopies;
      const total = b.total_copies !== undefined ? b.total_copies : b.totalCopies;
      return `
      <tr>
        <td><code>${esc(b.id)}</code></td>
        <td><div style="font-weight:600">${esc(b.title)}</div><div class="sub">${esc(b.author)}</div></td>
        <td>${esc(b.category)}</td>
        <td><small>${esc(b.isbn)}</small></td>
        <td>${esc(b.shelf)}</td>
        <td><strong>${avail}</strong> / ${total}</td>
        <td><span class="pill ${avail > 0 ? 'pill-ok' : 'pill-bad'}">${avail > 0 ? 'Available' : 'Out of Stock'}</span></td>
        <td><div class="row-actions">
          ${avail <= 0 ? `<button class="btn btn-small btn-solid" data-act="reserve-book-dialog" data-id="${esc(b.id)}" title="Reserve this title">Reserve</button>` : ''}
          <button class="btn btn-small btn-outline" data-act="view-book-details" data-id="${esc(b.id)}" title="View book details">View</button>
          <button class="btn btn-small btn-outline" data-act="edit-book" data-id="${esc(b.id)}">Edit</button>
          <button class="btn btn-small btn-alert" data-act="delete-book" data-id="${esc(b.id)}">Delete</button>
        </div></td>
      </tr>`;
    }).join('');
  }

  function filteredBooks() {
    const q = ($('book-q') ? $('book-q').value : '').trim().toLowerCase();
    const cat = $('book-cat') ? $('book-cat').value : '';
    const sort = $('book-sort') ? $('book-sort').value : 'title';
    return state.books
      .filter((b) => (!q || [b.title, b.author, b.isbn, b.id].some((v) => String(v).toLowerCase().includes(q))) && (!cat || b.category === cat))
      .sort((a, b) => {
        const aAvail = a.available_copies ?? a.availableCopies;
        const bAvail = b.available_copies ?? b.availableCopies;
        return sort === 'author' ? a.author.localeCompare(b.author)
          : sort === 'available' ? bAvail - aAvail
          : sort === 'popular' ? (b.issue_count || 0) - (a.issue_count || 0)
          : a.title.localeCompare(b.title);
      });
  }

  const views = {
    dashboard() {
      const { books, members, issues, reservations, activities, kpi } = state;
      const totalTitles = kpi.total_titles ?? books.length;
      const available = kpi.available_copies ?? books.reduce((s, b) => s + (b.available_copies ?? b.availableCopies ?? 0), 0);
      const activeBorrowings = kpi.active_borrowings ?? issues.filter((x) => !(x.return_date || x.returnDate)).length;
      const overdue = kpi.overdue_books ?? issues.filter((x) => issueStatus(x) === 'Overdue').length;
      const pendingRes = kpi.pending_reservations ?? reservations.filter((r) => r.status === 'Pending').length;
      const unpaidFines = kpi.unpaid_fines ?? state.fines.filter((f) => f.status === 'Unpaid').reduce((s, f) => s + f.amount, 0);

      const popular = [...books].sort((a, b) => (b.issue_count || b.issueCount || 0) - (a.issue_count || a.issueCount || 0)).slice(0, 4);

      const kpiCard = (label, value, note, ic, tone) => `
        <div class="kpi">
          <div class="kpi-top"><div class="kpi-label">${label}</div><div class="kpi-icon ${tone}">${icon(ic, 22)}</div></div>
          <div class="kpi-value">${value}</div>
          <div class="kpi-note">${note}</div>
        </div>`;

      return `
        <div class="page-head">
          <div>
            <h1>Good day, ${esc(user().name)} 👋</h1>
            <p>Techno Main Salt Lake Central Library • SQLite Realtime Database Engine</p>
          </div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">
            <button class="btn btn-outline" data-act="db-info">${icon('database')} Database Status</button>
            <button class="btn btn-solid" data-act="issue-dialog">${icon('plus')} Issue Book</button>
          </div>
        </div>

        <div class="kpis">
          ${kpiCard('Total Catalog Titles', totalTitles, 'Persisted in SQLite database', 'logo', '')}
          ${kpiCard('Available Copies', available, 'In stock & ready to borrow', 'check', 'ok')}
          ${kpiCard('Active Borrowings', activeBorrowings, 'With students and faculty', 'loan', '')}
          ${kpiCard('Registered Members', members.length, 'Verified TMSL campus users', 'users', '')}
          ${kpiCard('Overdue Borrowings', overdue, 'Exceeded due date limit', 'clock', 'bad')}
          ${kpiCard('Unpaid Fines', money(unpaidFines), `${pendingRes} reservation(s) pending`, 'coin', 'warn')}
        </div>

        <div class="split">
          <div class="card">
            <div class="card-head">
              <h3>Popular Books in Demand</h3>
              <button class="btn btn-small btn-outline" data-nav="books">View All Catalog</button>
            </div>
            <div class="shelf-grid">
              ${popular.map((b) => {
                const avail = b.available_copies ?? b.availableCopies;
                return `
                <div class="tile">
                  <div class="tile-cover" style="background:${esc(b.cover_bg || b.coverBg || '#1e293b')}"><span>${esc(b.title)}</span></div>
                  <div class="tile-body">
                    <div class="tile-title" title="${esc(b.title)}">${esc(b.title)}</div>
                    <div class="tile-author">${esc(b.author)}</div>
                    <div class="tile-foot">
                      <span class="pill ${avail > 0 ? 'pill-ok' : 'pill-bad'}">${avail > 0 ? `${avail} copies ready` : 'Out of stock'}</span>
                      <span>★ ${b.rating || 4.5}</span>
                    </div>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <h3>Recent System Activity</h3>
              <button class="btn btn-small btn-outline" data-act="refresh-data" title="Sync live changes">${icon('refresh')} Sync</button>
            </div>
            <div class="feed">
              ${activities.length ? activities.slice(0, 6).map((a) => `
                <div class="feed-item">
                  <div class="feed-avatar">${esc((a.user_name || a.userName || 'U').charAt(0))}</div>
                  <div class="feed-text">
                    <div><strong>${esc(a.user_name || a.userName)}</strong> ${esc((a.action || '').toLowerCase())} <em>"${esc(a.book_title || a.bookTitle)}"</em></div>
                    <div class="feed-time">${esc(ago(a.ts))}</div>
                  </div>
                </div>`).join('') : '<p class="muted" style="padding:1rem">No recent activity logged.</p>'}
            </div>
          </div>
        </div>`;
    },

    books() {
      return `
        <div class="page-head">
          <div><h1>Book Catalog</h1><p>Persisted SQLite catalog records with stock availability and shelf management.</p></div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">
            <button class="btn btn-outline" data-act="refresh-data">${icon('refresh')} Refresh</button>
            <button class="btn btn-solid" data-act="add-book">${icon('plus')} Add New Book</button>
          </div>
        </div>
        <div class="card">
          <div class="toolbar">
            <div class="field-search">${icon('search')}<input type="text" id="book-q" placeholder="Search by title, author, ISBN or ID..." aria-label="Search books"></div>
            <div class="filters">
              <select class="select" id="book-cat" aria-label="Filter by category">${categoryOptions('', true)}</select>
              <select class="select" id="book-sort" aria-label="Sort books">
                <option value="title">Sort by Title</option>
                <option value="author">Sort by Author</option>
                <option value="available">Sort by Stock Availability</option>
                <option value="popular">Sort by Popularity (Issues)</option>
              </select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Book ID</th><th>Title &amp; Author</th><th>Category</th><th>ISBN</th><th>Shelf</th><th>Copies (Avail/Total)</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody id="book-rows">${bookRows(filteredBooks())}</tbody>
            </table>
          </div>
        </div>`;
    },

    members() {
      return `
        <div class="page-head">
          <div><h1>Library Members</h1><p>Registered students, faculty members, and library administration officers.</p></div>
          <button class="btn btn-solid" data-act="add-member">${icon('userplus')} Add Member</button>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Member ID</th><th>Name &amp; Email</th><th>Department</th><th>Role</th><th>Phone</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                ${state.members.map((m) => `
                  <tr>
                    <td><code>${esc(m.id)}</code></td>
                    <td><div style="font-weight:600">${esc(m.name)}</div><div class="sub">${esc(m.email)}</div></td>
                    <td>${esc(m.department)}</td>
                    <td><span class="pill pill-info">${esc(m.role)}</span></td>
                    <td>${esc(m.phone)}</td>
                    <td><span class="pill ${m.status === 'Active' ? 'pill-ok' : 'pill-bad'}">${esc(m.status)}</span></td>
                    <td>${fmtDate(m.joined_date || m.joinedDate)}</td>
                    <td><div class="row-actions">
                      <button class="btn btn-small btn-outline" data-act="view-member-history" data-id="${esc(m.id)}">History</button>
                      <button class="btn btn-small btn-outline" data-act="edit-member" data-id="${esc(m.id)}">Edit</button>
                    </div></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    },

    circulation() {
      return `
        <div class="page-head">
          <div><h1>Circulation Management</h1><p>Active book borrowings, returns processing, and automated overdue penalty checks.</p></div>
          <button class="btn btn-solid" data-act="issue-dialog">${icon('plus')} Issue Book</button>
        </div>
        <div class="card">
          <div class="card-head">
            <h3>Active &amp; Historical Borrowing Records</h3>
            <span class="badge" style="font-size:.8rem;color:var(--ink-muted)">Total: ${state.issues.length} records</span>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Issue ID</th><th>Member</th><th>Book Title</th><th>Issue Date</th><th>Due Date</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${state.issues.map((x) => {
                  const b = bookOf(x.book_id || x.bookId);
                  const m = memberOf(x.member_id || x.memberId);
                  const st = issueStatus(x);
                  const bTitle = x.book_title || (b ? b.title : (x.book_id || x.bookId));
                  const mName = x.member_name || (m ? m.name : (x.member_id || x.memberId));
                  return `
                    <tr>
                      <td><code>${esc(x.id)}</code></td>
                      <td><div style="font-weight:600">${esc(mName)}</div><small class="muted">${esc(x.member_id || x.memberId)}</small></td>
                      <td><div style="font-weight:600">${esc(bTitle)}</div><small class="muted">${esc(x.book_id || x.bookId)}</small></td>
                      <td>${fmtDate(x.issue_date || x.issueDate)}</td>
                      <td>${fmtDate(x.due_date || x.dueDate)}</td>
                      <td><span class="pill ${pillFor.issue[st]}">${st}</span></td>
                      <td>${st !== 'Returned'
                        ? `<button class="btn btn-small btn-outline" data-act="return-book" data-id="${esc(x.id)}">Return Book</button>`
                        : '<small class="muted ok-text">✓ Returned</small>'}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    },

    reservations() {
      return `
        <div class="page-head">
          <div><h1>Book Reservations</h1><p>Manage reservations for in-demand and reserved catalogue items.</p></div>
          <button class="btn btn-solid" data-act="reserve-book-dialog">${icon('plus')} New Reservation</button>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Res ID</th><th>Member</th><th>Book Title</th><th>Request Date</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${state.reservations.length ? state.reservations.map((r) => {
                  const b = bookOf(r.book_id || r.bookId);
                  const m = memberOf(r.member_id || r.memberId);
                  const bTitle = r.book_title || (b ? b.title : (r.book_id || r.bookId));
                  const mName = r.member_name || (m ? m.name : (r.member_id || r.memberId));
                  return `
                    <tr>
                      <td><code>${esc(r.id)}</code></td>
                      <td>${esc(mName)}</td>
                      <td>${esc(bTitle)}</td>
                      <td>${fmtDate(r.date)}</td>
                      <td><span class="pill ${pillFor.res[r.status] || 'pill-mute'}">${esc(r.status)}</span></td>
                      <td>
                        <div class="row-actions">
                          ${r.status === 'Pending' ? `
                            <button class="btn btn-small btn-solid" data-act="approve-res" data-id="${esc(r.id)}">Approve</button>
                            <button class="btn btn-small btn-alert" data-act="cancel-res" data-id="${esc(r.id)}">Cancel</button>
                          ` : r.status === 'Approved' ? `
                            <button class="btn btn-small btn-outline" data-act="complete-res" data-id="${esc(r.id)}">Fulfill</button>
                            <button class="btn btn-small btn-alert" data-act="cancel-res" data-id="${esc(r.id)}">Cancel</button>
                          ` : `<small class="muted">${esc(r.status)}</small>`}
                        </div>
                      </td>
                    </tr>`;
                }).join('') : '<tr><td colspan="6" class="empty">No reservations recorded.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    },

    fines() {
      const unpaidCount = state.fines.filter((f) => f.status === 'Unpaid').length;
      const unpaidTotal = state.fines.filter((f) => f.status === 'Unpaid').reduce((acc, f) => acc + (f.amount || 0), 0);

      return `
        <div class="page-head">
          <div>
            <h1>Fines Management</h1>
            <p>Track late returns, compute penalties automatically, and record collection receipts.</p>
          </div>
          <div style="font-size:.9rem;font-weight:600;background:var(--panel-alt);padding:.6rem 1rem;border-radius:var(--r-md);border:1px solid var(--line)">
            Outstanding Balance: <span style="color:var(--bad)">${money(unpaidTotal)}</span> (${unpaidCount} unpaid)
          </div>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Fine ID</th><th>Member</th><th>Book Title</th><th>Days Overdue</th><th>Penalty Amount</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${state.fines.length ? state.fines.map((f) => {
                  const b = bookOf(f.book_id || f.bookId);
                  const m = memberOf(f.member_id || f.memberId);
                  const bTitle = f.book_title || (b ? b.title : (f.book_id || f.bookId));
                  const mName = f.member_name || (m ? m.name : (f.member_id || f.memberId));
                  return `
                    <tr>
                      <td><code>${esc(f.id)}</code></td>
                      <td><div style="font-weight:600">${esc(mName)}</div><small class="muted">${esc(f.member_id || f.memberId)}</small></td>
                      <td>${esc(bTitle)}</td>
                      <td>${f.days_overdue || f.daysOverdue} days</td>
                      <td><strong>${money(f.amount)}</strong></td>
                      <td><span class="pill ${f.status === 'Paid' ? 'pill-ok' : 'pill-bad'}">${esc(f.status)}</span></td>
                      <td>${f.status === 'Unpaid'
                        ? `<button class="btn btn-small btn-solid" data-act="pay-fine" data-id="${esc(f.id)}">Mark Paid</button>`
                        : `<small class="ok-text">✓ Paid ${f.paid_date ? fmtDate(f.paid_date) : ''}</small>`}</td>
                    </tr>`;
                }).join('') : '<tr><td colspan="7" class="empty">No fines registered.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    },

    reports() {
      // Monthly circulation: issues grouped by issue month over the last 6 months
      const now = new Date();
      const months = [];
      for (let k = 5; k >= 0; k--) {
        const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
        months.push({ key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: d.toLocaleDateString('en-US', { month: 'short' }), n: 0 });
      }
      state.issues.forEach((x) => {
        const idate = x.issue_date || x.issueDate || '';
        const m = months.find((mm) => idate.startsWith(mm.key));
        if (m) m.n++;
      });
      const peak = Math.max(1, ...months.map((m) => m.n));
      const bw = 44, gap = 28, base = 160, h = 130;
      const bars = months.map((m, i) => {
        const bh = Math.round((m.n / peak) * h);
        const x = 30 + i * (bw + gap);
        return `<rect x="${x}" y="${base - bh}" width="${bw}" height="${bh}" rx="5" fill="var(--accent)" opacity=".9"/>
                <text x="${x + bw / 2}" y="${base - bh - 6}" font-size="12" text-anchor="middle" fill="var(--ink)">${m.n}</text>
                <text x="${x + bw / 2}" y="180" font-size="12" text-anchor="middle" fill="var(--ink-muted)">${esc(m.label)}</text>`;
      }).join('');

      // Category share of issues
      const share = {};
      state.books.forEach((b) => {
        const cat = b.category || 'General';
        const cnt = b.issue_count || b.issueCount || 0;
        share[cat] = (share[cat] || 0) + cnt;
      });
      const total = Object.values(share).reduce((a, b) => a + b, 0) || 1;
      const colors = ['#0d9488', '#6366f1', '#f59e0b', '#ec4899', '#64748b'];
      const entries = Object.entries(share).sort((a, b) => b[1] - a[1]);
      let offset = 0;
      const arcs = entries.map(([, n], i) => {
        const pct = (n / total) * 100;
        const seg = `<circle cx="18" cy="18" r="15.9155" fill="none" stroke="${colors[i % colors.length]}" stroke-width="3.8" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${-offset}" transform="rotate(-90 18 18)"/>`;
        offset += pct;
        return seg;
      }).join('');
      const legend = entries.map(([c, n], i) =>
        `<div><i style="background:${colors[i % colors.length]}"></i>${esc(c)} (${Math.round((n / total) * 100)}%)</div>`).join('');

      return `
        <div class="page-head">
          <div><h1>Reports &amp; Analytics</h1><p>Aggregated utilization trends and category distributions computed from the database.</p></div>
          <button class="btn btn-outline" data-act="refresh-data">${icon('refresh')} Refresh Metrics</button>
        </div>
        <div class="split">
          <div class="card">
            <h3>Monthly Circulation Volume</h3>
            <div class="chart">
              <svg viewBox="0 0 500 195" role="img" aria-label="Books issued per month">
                <line x1="20" y1="160" x2="490" y2="160" stroke="var(--line)"/>
                ${bars}
              </svg>
            </div>
          </div>
          <div class="card">
            <h3>Borrowing Volume by Category</h3>
            <div class="chart">
              <svg viewBox="0 0 36 36" style="max-width:170px" role="img" aria-label="Borrowing share by category">
                <circle cx="18" cy="18" r="15.9155" fill="none" stroke="var(--line)" stroke-width="3.8"/>
                ${arcs}
              </svg>
              <div class="legend">${legend}</div>
            </div>
          </div>
        </div>`;
    },

    settings() {
      const finePerDay = state.settings.fine_per_day || '5';
      const borrowDays = state.settings.default_borrow_days || '14';
      const libName = state.settings.library_name || 'ShelfWise | Techno Main Salt Lake Central Library';

      return `
        <div class="page-head">
          <div><h1>Settings &amp; Database Controls</h1><p>Configuration rules, JSON database exports, and demonstration data reset.</p></div>
        </div>

        <div class="split">
          <div class="card" style="gap:1.2rem">
            <h3>Library Policy Rules</h3>
            <p class="muted" style="font-size:.88rem">These settings directly govern overdue fine calculations and default loan periods in SQLite.</p>
            <div class="form">
              <div class="field wide">
                <label for="cfg-lib-name">Library Name</label>
                <input type="text" class="input" id="cfg-lib-name" value="${esc(libName)}">
              </div>
              <div class="field">
                <label for="cfg-fine">Fine Rate (₹ / Day)</label>
                <input type="number" class="input" id="cfg-fine" value="${esc(finePerDay)}" min="1">
              </div>
              <div class="field">
                <label for="cfg-borrow-days">Default Borrow Duration (Days)</label>
                <input type="number" class="input" id="cfg-borrow-days" value="${esc(borrowDays)}" min="1" max="90">
              </div>
            </div>
            <div>
              <button class="btn btn-solid" data-act="save-settings">Save System Settings</button>
            </div>
          </div>

          <div class="card" style="gap:1.2rem">
            <h3>Database Backup &amp; Reset</h3>
            <p class="muted" style="font-size:.88rem">Download full database tables as JSON, inspect SQLite connectivity, or reset to demo seed data.</p>
            <div style="display:flex;flex-direction:column;gap:.75rem">
              <button class="btn btn-outline" data-act="db-info">${icon('database')} Inspect SQLite Database</button>
              <button class="btn btn-solid" data-act="export">Export Full Database (JSON)</button>
              <button class="btn btn-outline" data-act="reset" style="color:var(--bad)">Reset Database to Seed State</button>
            </div>
          </div>
        </div>`;
    }
  };

  /* =====================================================================
     7. RENDERING & NAVIGATION
     ===================================================================== */
  function render() {
    const main = $('main-content');
    main.innerHTML = (views[state.section] || views.dashboard)();
    document.querySelectorAll('.menu-link[data-nav]').forEach((b) => {
      const on = b.dataset.nav === state.section;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    paintHeader();
  }

  function go(section) {
    if (!views[section]) return;
    state.section = section;
    render();
    closeSidebar();
    closeAccount();
    window.scrollTo(0, 0);
  }

  function paintHeader() {
    const u = user();
    $('account-avatar').textContent = initials(u.name);
    $('account-name').textContent = u.name;
    $('account-role').textContent = u.role;
    $('alert-dot').hidden = state.alertsSeen || buildAlerts().length === 0;
  }

  function buildAlerts() {
    const list = [];
    const late = state.issues.filter((x) => issueStatus(x) === 'Overdue');
    if (late.length) {
      const names = late.slice(0, 2).map((x) => x.book_title || (bookOf(x.book_id || x.bookId) || {}).title || 'Book').join(' & ');
      list.push({ title: `${late.length} Book${late.length > 1 ? 's' : ''} Overdue`, desc: `${names}${late.length > 2 ? ' and more' : ''} are past due.` });
    }
    const pend = state.reservations.filter((r) => r.status === 'Pending');
    pend.slice(0, 3).forEach((r) => {
      const bTitle = r.book_title || (bookOf(r.book_id || r.bookId) || {}).title || 'Book';
      const mName = r.member_name || (memberOf(r.member_id || r.memberId) || {}).name || 'Member';
      list.push({ title: 'Pending Reservation', desc: `${mName} requested "${bTitle}".` });
    });
    return list;
  }

  /* ---- Sidebar & account menu ---- */
  function closeSidebar() { $('sidebar').classList.remove('open'); $('scrim').classList.remove('show'); }
  function toggleSidebar() { $('sidebar').classList.toggle('open'); $('scrim').classList.toggle('show'); }
  function closeAccount() { $('account-popover').classList.remove('open'); $('account-btn').setAttribute('aria-expanded', 'false'); }
  function toggleAccount() {
    const open = $('account-popover').classList.toggle('open');
    $('account-btn').setAttribute('aria-expanded', String(open));
  }

  /* ---- Theme ---- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('theme-btn').innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0b1220' : '#1b2a49');
  }
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

  /* =====================================================================
     8. FORMS, MODALS & DIALOGS
     ===================================================================== */
  function fieldError(id, bad) {
    const wrap = $(id) && $(id).closest('.field');
    if (wrap) wrap.classList.toggle('invalid', bad);
    return bad;
  }

  function issueDialog() {
    const activeMembers = state.members.filter((m) => m.status === 'Active');
    const avail = state.books.filter((b) => (b.available_copies ?? b.availableCopies) > 0);
    if (!avail.length) return toast('No books currently have available copies in stock.', 'warning');
    const borrowDays = parseInt(state.settings.default_borrow_days || 14, 10);

    dialog.open('Issue Book to Member', `
      <div class="form">
        <div class="field wide"><label for="f-member">Select Member</label>
          <select class="select" id="f-member">${activeMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.id)} - ${esc(m.role)})</option>`).join('')}</select></div>
        <div class="field wide"><label for="f-book">Select Book Title</label>
          <select class="select" id="f-book">${avail.map((b) => {
            const num = b.available_copies ?? b.availableCopies;
            return `<option value="${esc(b.id)}">${esc(b.title)} (${num} in stock)</option>`;
          }).join('')}</select></div>
        <div class="field wide"><label for="f-due">Due Date</label>
          <input type="date" class="input" id="f-due" value="${shift(borrowDays)}" min="${shift(1)}">
          <span class="hint">Due date must be after today.</span></div>
      </div>`,
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-issue">Issue Book</button>`);
  }

  async function submitIssue() {
    if (fieldError('f-due', !$('f-due').value || $('f-due').value <= today())) return;
    try {
      const memberId = $('f-member').value;
      const bookId = $('f-book').value;
      const dueDate = $('f-due').value;

      await api.post('/issues', { memberId, bookId, dueDate, user_name: user().name });
      dialog.close();
      toast('Book successfully issued and recorded in database!', 'success');
      await loadInitialData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function bookForm(b) {
    const v = b || { title: '', author: '', category: CATEGORIES[0], isbn: '', total_copies: 5, available_copies: 5, shelf: '' };
    const avail = v.available_copies ?? v.availableCopies ?? 5;
    const total = v.total_copies ?? v.totalCopies ?? 5;
    return `
      <div class="form">
        <div class="field wide"><label for="f-title">Book Title</label>
          <input type="text" class="input" id="f-title" value="${esc(v.title)}" placeholder="e.g. Designing Data-Intensive Applications"><span class="hint">Title is required.</span></div>
        <div class="field"><label for="f-author">Author(s)</label>
          <input type="text" class="input" id="f-author" value="${esc(v.author)}" placeholder="e.g. Martin Kleppmann"><span class="hint">Author is required.</span></div>
        <div class="field"><label for="f-cat">Category</label>
          <select class="select" id="f-cat">${categoryOptions(v.category)}</select></div>
        <div class="field"><label for="f-isbn">ISBN</label>
          <input type="text" class="input" id="f-isbn" value="${esc(v.isbn)}" placeholder="978-..."><span class="hint">ISBN is required.</span></div>
        <div class="field"><label for="f-total">Total Copies</label>
          <input type="number" class="input" id="f-total" value="${total}" min="1"><span class="hint">Enter at least 1.</span></div>
        ${b ? `
        <div class="field"><label for="f-avail">Available Copies</label>
          <input type="number" class="input" id="f-avail" value="${avail}" min="0"><span class="hint">Must be between 0 and total copies.</span></div>
        <div class="field"><label for="f-shelf">Shelf Location</label>
          <input type="text" class="input" id="f-shelf" value="${esc(v.shelf)}"><span class="hint">Shelf is required.</span></div>` : ''}
      </div>`;
  }

  function readBookForm(editing) {
    const d = {
      title: $('f-title').value.trim(), author: $('f-author').value.trim(), category: $('f-cat').value,
      isbn: $('f-isbn').value.trim(), totalCopies: parseInt($('f-total').value, 10),
      user_name: user().name
    };
    let bad = false;
    bad = fieldError('f-title', !d.title) || bad;
    bad = fieldError('f-author', !d.author) || bad;
    bad = fieldError('f-isbn', !d.isbn) || bad;
    bad = fieldError('f-total', !Number.isInteger(d.totalCopies) || d.totalCopies < 1) || bad;
    if (editing) {
      d.availableCopies = parseInt($('f-avail').value, 10);
      d.shelf = $('f-shelf').value.trim();
      bad = fieldError('f-avail', !Number.isInteger(d.availableCopies) || d.availableCopies < 0 || d.availableCopies > d.totalCopies) || bad;
      bad = fieldError('f-shelf', !d.shelf) || bad;
    }
    return bad ? null : d;
  }

  function addBookDialog() {
    dialog.open('Add New Book to Catalog', bookForm(null),
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-add-book">Save to Database</button>`);
  }

  function editBookDialog(id) {
    const b = bookOf(id);
    if (!b) return toast('Book record not found.', 'error');
    dialog.open('Edit Book', bookForm(b),
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-edit-book" data-id="${esc(id)}">Save Changes</button>`);
  }

  async function viewBookDetails(id) {
    try {
      const b = await api.get(`/books/${encodeURIComponent(id)}`);
      if (!b) return toast('Book not found.', 'error');

      const borrowers = b.active_issues || [];
      const borrowList = borrowers.length ? `
        <table class="table" style="margin-top:.75rem">
          <thead><tr><th>Member</th><th>Issue Date</th><th>Due Date</th></tr></thead>
          <tbody>
            ${borrowers.map((i) => `<tr><td><b>${esc(i.member_name)}</b><br><small class="muted">${esc(i.email)}</small></td><td>${fmtDate(i.issue_date)}</td><td>${fmtDate(i.due_date)}</td></tr>`).join('')}
          </tbody>
        </table>` : '<p class="muted" style="margin-top:.5rem">No copies currently issued.</p>';

      dialog.open(`Book: ${b.title}`, `
        <div style="display:flex;flex-direction:column;gap:.9rem">
          <dl class="kv">
            <dt>Book ID</dt><dd><code>${esc(b.id)}</code></dd>
            <dt>Author</dt><dd>${esc(b.author)}</dd>
            <dt>Category</dt><dd>${esc(b.category)}</dd>
            <dt>ISBN</dt><dd>${esc(b.isbn)}</dd>
            <dt>Shelf</dt><dd>${esc(b.shelf)}</dd>
            <dt>Stock Status</dt><dd><b>${b.available_copies} available</b> / ${b.total_copies} total</dd>
            <dt>Issue Count</dt><dd>${b.issue_count} times</dd>
          </dl>
          <div>
            <h4 style="margin-top:.5rem">Active Borrowers</h4>
            ${borrowList}
          </div>
        </div>`,
        '<button class="btn btn-outline" data-act="close-dialog">Close</button>');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function addMemberDialog() {
    dialog.open('Register New Member', `
      <div class="form">
        <div class="field wide"><label for="m-name">Full Name</label><input type="text" class="input" id="m-name"><span class="hint">Name is required.</span></div>
        <div class="field"><label for="m-email">Email</label><input type="email" class="input" id="m-email" placeholder="name@technomain.ac.in"><span class="hint">Enter valid email.</span></div>
        <div class="field"><label for="m-phone">Phone</label><input type="tel" class="input" id="m-phone" placeholder="+91 ..."><span class="hint">Phone is required.</span></div>
        <div class="field"><label for="m-dept">Department</label><input type="text" class="input" id="m-dept" placeholder="Computer Science"><span class="hint">Department is required.</span></div>
        <div class="field"><label for="m-role">Role</label><select class="select" id="m-role">${ROLES.map((r) => `<option${r === 'Student' ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
      </div>`,
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-member">Register Member</button>`);
  }

  function editMemberDialog(id) {
    const m = memberOf(id);
    if (!m) return toast('Member not found.', 'error');
    dialog.open(`Edit Member: ${m.name}`, `
      <div class="form">
        <div class="field wide"><label for="em-name">Full Name</label><input type="text" class="input" id="em-name" value="${esc(m.name)}"><span class="hint">Name is required.</span></div>
        <div class="field"><label for="em-phone">Phone</label><input type="tel" class="input" id="em-phone" value="${esc(m.phone)}"><span class="hint">Phone is required.</span></div>
        <div class="field"><label for="em-dept">Department</label><input type="text" class="input" id="em-dept" value="${esc(m.department)}"><span class="hint">Department is required.</span></div>
        <div class="field"><label for="em-role">Role</label><select class="select" id="em-role">${ROLES.map((r) => `<option${r === m.role ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
        <div class="field"><label for="em-status">Status</label><select class="select" id="em-status">
          <option value="Active"${m.status === 'Active' ? ' selected' : ''}>Active</option>
          <option value="Suspended"${m.status === 'Suspended' ? ' selected' : ''}>Suspended</option>
        </select></div>
      </div>`,
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-edit-member" data-id="${esc(id)}">Save Changes</button>`);
  }

  async function viewMemberHistory(id) {
    try {
      const m = await api.get(`/members/${encodeURIComponent(id)}`);
      if (!m) return toast('Member not found.', 'error');

      const borrowings = m.borrowings || [];
      const historyRows = borrowings.length ? borrowings.map((b) => `
        <tr>
          <td><code>${esc(b.id)}</code></td>
          <td>${esc(b.book_title)}</td>
          <td>${fmtDate(b.issue_date)}</td>
          <td>${fmtDate(b.due_date)}</td>
          <td><span class="pill ${b.return_date ? 'pill-ok' : (b.due_date < today() ? 'pill-bad' : 'pill-info')}">${b.return_date ? 'Returned' : (b.due_date < today() ? 'Overdue' : 'Active')}</span></td>
        </tr>`).join('') : '<tr><td colspan="5" class="empty">No borrowing records found.</td></tr>';

      dialog.open(`Member Profile & History: ${m.name}`, `
        <div style="display:flex;flex-direction:column;gap:1rem">
          <dl class="kv">
            <dt>ID</dt><dd><code>${esc(m.id)}</code></dd>
            <dt>Email</dt><dd>${esc(m.email)}</dd>
            <dt>Department</dt><dd>${esc(m.department)}</dd>
            <dt>Role & Status</dt><dd><span class="pill pill-info">${esc(m.role)}</span> <span class="pill ${m.status === 'Active' ? 'pill-ok' : 'pill-bad'}">${esc(m.status)}</span></dd>
          </dl>
          <div>
            <h4>Borrowing History</h4>
            <div class="table-wrap" style="max-height:240px;overflow-y:auto;margin-top:.5rem">
              <table class="table">
                <thead><tr><th>Issue ID</th><th>Book</th><th>Issued</th><th>Due</th><th>Status</th></tr></thead>
                <tbody>${historyRows}</tbody>
              </table>
            </div>
          </div>
        </div>`,
        '<button class="btn btn-outline" data-act="close-dialog">Close</button>');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function reserveBookDialog(bookId) {
    const activeMembers = state.members.filter((m) => m.status === 'Active');
    const b = bookOf(bookId);

    dialog.open('Create Book Reservation', `
      <div class="form">
        <div class="field wide"><label for="r-member">Member Requesting</label>
          <select class="select" id="r-member">${activeMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.id)})</option>`).join('')}</select></div>
        <div class="field wide"><label for="r-book">Book Title</label>
          <select class="select" id="r-book">${state.books.map((x) => `<option value="${esc(x.id)}"${x.id === bookId ? ' selected' : ''}>${esc(x.title)} (${(x.available_copies ?? x.availableCopies)} in stock)</option>`).join('')}</select></div>
      </div>`,
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-reservation">Confirm Reservation</button>`);
  }

  async function dbInfoDialog() {
    try {
      const health = await api.get('/health');
      dialog.open('SQLite Database & Backend Inspector', `
        <div style="display:flex;flex-direction:column;gap:1.2rem">
          <div style="display:flex;align-items:center;gap:.75rem">
            <span class="db-dot" style="width:12px;height:12px"></span>
            <div>
              <div style="font-size:1.05rem;font-weight:700">SQLite Database Active</div>
              <div class="muted" style="font-size:.82rem">Engine: SQLite ${esc(health.sqlite_version)} • Status: ${esc(health.status)}</div>
            </div>
          </div>
          <dl class="kv">
            <dt>Database File</dt><dd><code>library.db</code> (~${health.db_size_kb || 0} KB)</dd>
            <dt>Backend REST</dt><dd>Python ThreadingHTTPServer (port 8000)</dd>
            <dt>Catalog Books</dt><dd><strong>${health.records.total_titles}</strong> titles (${health.records.available_copies} available copies)</dd>
            <dt>Total Members</dt><dd><strong>${health.records.total_members}</strong> registered campus users</dd>
            <dt>Circulation</dt><dd><strong>${health.records.active_borrowings}</strong> active issues (${health.records.overdue_books} overdue)</dd>
            <dt>Reservations</dt><dd><strong>${health.records.pending_reservations}</strong> pending requests</dd>
            <dt>Unpaid Penalties</dt><dd><strong>${money(health.records.unpaid_fines)}</strong> total unpaid fines</dd>
          </dl>
          <div style="background:var(--panel-alt);padding:.8rem;border-radius:var(--r-md);font-size:.84rem;color:var(--ink-soft)">
            💡 <em>All operations (issuing, returns, fines, reservations) execute as ACID transactions inside SQLite.</em>
          </div>
        </div>`,
        `${cancelBtn}<button class="btn btn-solid" data-act="refresh-data">Sync Now</button>`);
    } catch (err) {
      dialog.open('Server Connection Diagnostics', `
        <div style="display:flex;flex-direction:column;gap:1rem">
          <div style="display:flex;align-items:center;gap:.75rem">
            <span class="db-dot" style="width:12px;height:12px;background:#ef4444;box-shadow:0 0 0 2px rgba(239,68,68,.3);animation:none"></span>
            <div>
              <div style="font-size:1.05rem;font-weight:700;color:var(--bad)">Backend Server Offline</div>
              <div class="muted" style="font-size:.82rem">Cannot connect to http://localhost:8000/api/health</div>
            </div>
          </div>
          <div style="background:var(--panel-alt);border:1px solid var(--line);border-radius:var(--r-md);padding:1rem;font-size:.88rem;line-height:1.6">
            <strong>How to resolve:</strong>
            <ol style="margin-left:1.2rem;margin-top:.4rem">
              <li>Open your project folder and double-click <strong><code>run.bat</code></strong>.</li>
              <li><strong>Do not close the black Command Prompt window!</strong> That window is the Python server running in the background.</li>
              <li>In your browser address bar, make sure the URL is <code>http://localhost:8000</code> (not <code>file:///...</code>).</li>
            </ol>
          </div>
        </div>`,
        `${cancelBtn}<button class="btn btn-solid" data-act="refresh-data">🔄 Retry Connection</button>`);
    }
  }

  function switchRoleDialog() {
    dialog.open('Switch Demo Role', `
      <p class="muted" style="font-size:.88rem;margin-bottom:1rem">Choose which registered member profile you want to act as in this session.</p>
      <div class="field"><label for="f-role-user">Active Member</label>
        <select class="select" id="f-role-user">${state.members.filter((m) => m.status === 'Active').map((m) =>
          `<option value="${esc(m.id)}"${m.id === state.userId ? ' selected' : ''}>${esc(m.name)} — ${esc(m.role)} (${esc(m.department)})</option>`).join('')}</select></div>`,
      `${cancelBtn}<button class="btn btn-solid" data-act="submit-role">Switch Profile</button>`);
  }

  function profileDialog() {
    const u = user();
    dialog.open('My Profile', `
      <dl class="kv">
        <dt>Name</dt><dd>${esc(u.name)}</dd>
        <dt>Member ID</dt><dd><code>${esc(u.id)}</code></dd>
        <dt>Role</dt><dd><span class="pill pill-info">${esc(u.role)}</span></dd>
        <dt>Email</dt><dd>${esc(u.email)}</dd>
        <dt>Phone</dt><dd>${esc(u.phone)}</dd>
        <dt>Department</dt><dd>${esc(u.department)}</dd>
        <dt>Member Since</dt><dd>${fmtDate(u.joined_date || u.joinedDate)}</dd>
      </dl>`, '<button class="btn btn-outline" data-act="close-dialog">Close</button>');
  }

  function notificationsDialog() {
    const list = buildAlerts();
    dialog.open('Notifications & Overdue Alerts', list.length
      ? `<div class="plain-list">${list.map((n) => `<div><strong>${esc(n.title)}</strong><span>${esc(n.desc)}</span></div>`).join('')}</div>`
      : '<p class="muted">You are all caught up! No overdue items or pending requests.</p>',
      '<button class="btn btn-outline" data-act="close-dialog">Close</button>');
    state.alertsSeen = true;
    paintHeader();
  }

  function shortcutsDialog() {
    const row = (k, d) => `<div class="key-row"><span>${d}</span><kbd>${k}</kbd></div>`;
    const fineRate = state.settings.fine_per_day || 5;
    dialog.open('Shortcuts & Help', `
      ${row('Ctrl / ⌘ + K', 'Open instant quick search')}
      ${row('Esc', 'Close any dialog or search')}
      ${row('↑ / ↓', 'Navigate search items')}
      ${row('Enter', 'Open selected search result')}
      <p class="muted" style="font-size:.85rem;margin-top:1rem">Overdue fine rate: ${money(fineRate)} per calendar day past due date. Calculated automatically on return.</p>`,
      '<button class="btn btn-outline" data-act="close-dialog">Close</button>');
  }

  /* =====================================================================
     9. QUICK SEARCH
     ===================================================================== */
  let searchHits = [];
  let searchIndex = 0;

  function openSearch() {
    $('search-overlay').classList.add('open');
    $('search-overlay').setAttribute('aria-hidden', 'false');
    $('search-input').value = '';
    runSearch();
    $('search-input').focus();
  }
  function closeSearch() {
    $('search-overlay').classList.remove('open');
    $('search-overlay').setAttribute('aria-hidden', 'true');
  }

  function runSearch() {
    const q = $('search-input').value.trim().toLowerCase();
    searchHits = [];
    searchIndex = 0;
    if (!q) { $('search-results').innerHTML = '<p class="muted" style="font-size:.88rem">Type to search across books, members, and reservations...</p>'; return; }
    const has = (...vals) => vals.some((v) => String(v ?? '').toLowerCase().includes(q));

    state.books.filter((b) => has(b.title, b.author, b.isbn, b.id)).slice(0, 5)
      .forEach((b) => searchHits.push({ group: 'Books', label: b.title, meta: b.author, nav: 'books' }));
    state.members.filter((m) => has(m.name, m.email, m.id, m.department)).slice(0, 5)
      .forEach((m) => searchHits.push({ group: 'Members', label: m.name, meta: m.id, nav: 'members' }));
    state.reservations.filter((r) => {
      const bTitle = r.book_title || (bookOf(r.book_id || r.bookId) || {}).title;
      const mName = r.member_name || (memberOf(r.member_id || r.memberId) || {}).name;
      return has(r.id, mName, bTitle);
    }).slice(0, 5).forEach((r) => {
      const bTitle = r.book_title || (bookOf(r.book_id || r.bookId) || {}).title || r.book_id;
      const mName = r.member_name || (memberOf(r.member_id || r.memberId) || {}).name || r.member_id;
      searchHits.push({ group: 'Reservations', label: `${r.id} · ${bTitle}`, meta: mName, nav: 'reservations' });
    });
    paintSearch();
  }

  function paintSearch() {
    if (!searchHits.length) { $('search-results').innerHTML = '<p class="muted" style="font-size:.88rem">No matching results found.</p>'; return; }
    let html = '', last = '';
    searchHits.forEach((h, i) => {
      if (h.group !== last) { html += `<div class="quick-group">${h.group}</div>`; last = h.group; }
      html += `<button class="quick-item${i === searchIndex ? ' sel' : ''}" data-hit="${i}"><span>${esc(h.label)}</span><small>${esc(h.meta)}</small></button>`;
    });
    $('search-results').innerHTML = html;
    const sel = $('search-results').querySelector('.sel');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function pickHit(i) {
    const h = searchHits[i];
    if (!h) return;
    closeSearch();
    go(h.nav);
  }

  /* =====================================================================
     10. ACTION DISPATCHER
     ===================================================================== */
  const actions = {
    'toggle-sidebar': toggleSidebar,
    'toggle-theme'() {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    },
    'toggle-account': toggleAccount,
    'open-search': openSearch,
    'close-dialog': () => dialog.close(),
    notifications: notificationsDialog,
    profile() { closeAccount(); profileDialog(); },
    shortcuts: shortcutsDialog,
    'db-info': dbInfoDialog,
    'refresh-data': async () => {
      toast('Refreshing database records...', 'info');
      await loadInitialData();
      toast('Database synchronized!', 'success');
    },
    'switch-role'() { closeAccount(); closeSidebar(); switchRoleDialog(); },
    'submit-role'() {
      state.userId = $('f-role-user').value;
      try { localStorage.setItem(USER_KEY, state.userId); } catch (_) {}
      dialog.close();
      toast(`Now acting as ${user().name} (${user().role}).`, 'success', 'Role switched');
      render();
    },
    'issue-dialog': issueDialog,
    'submit-issue': submitIssue,
    'add-book': addBookDialog,
    'submit-add-book': async () => {
      const d = readBookForm(false);
      if (!d) return;
      try {
        await api.post('/books', d);
        dialog.close();
        toast('New book successfully saved to SQLite database!', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'edit-book': (el) => editBookDialog(el.dataset.id),
    'submit-edit-book': async (el) => {
      const d = readBookForm(true);
      if (!d) return;
      try {
        await api.put(`/books/${encodeURIComponent(el.dataset.id)}`, d);
        dialog.close();
        toast('Book details updated in database.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'delete-book': async (el) => {
      const b = bookOf(el.dataset.id);
      if (!b || !confirm(`Permanently delete "${b.title}" from the catalog?`)) return;
      try {
        await api.delete(`/books/${encodeURIComponent(b.id)}`);
        toast('Book record removed from database.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'view-book-details': (el) => viewBookDetails(el.dataset.id),
    'add-member': addMemberDialog,
    'submit-member': async () => {
      const d = {
        name: $('m-name').value.trim(), email: $('m-email').value.trim(), phone: $('m-phone').value.trim(),
        department: $('m-dept').value.trim(), role: $('m-role').value, user_name: user().name
      };
      let bad = false;
      bad = fieldError('m-name', !d.name) || bad;
      bad = fieldError('m-email', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) || bad;
      bad = fieldError('m-phone', !d.phone) || bad;
      bad = fieldError('m-dept', !d.department) || bad;
      if (bad) return;
      try {
        await api.post('/members', d);
        dialog.close();
        toast(`${d.name} registered into database.`, 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'edit-member': (el) => editMemberDialog(el.dataset.id),
    'submit-edit-member': async (el) => {
      const d = {
        name: $('em-name').value.trim(), phone: $('em-phone').value.trim(),
        department: $('em-dept').value.trim(), role: $('em-role').value,
        status: $('em-status').value, user_name: user().name
      };
      if (!d.name || !d.phone || !d.department) return toast('Please fill all required fields.', 'error');
      try {
        await api.put(`/members/${encodeURIComponent(el.dataset.id)}`, d);
        dialog.close();
        toast('Member record updated.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'view-member-history': (el) => viewMemberHistory(el.dataset.id),
    'return-book': async (el) => {
      try {
        const res = await api.post(`/issues/${encodeURIComponent(el.dataset.id)}/return`, { user_name: user().name });
        if (res && res.fine) {
          toast(`Returned late (${res.fine.days_overdue} days). A penalty fine of ${money(res.fine.amount)} was registered.`, 'warning', 'Book Returned Late');
        } else {
          toast('Book returned on time and copy restored to stock.', 'success');
        }
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'pay-fine': async (el) => {
      try {
        await api.post(`/fines/${encodeURIComponent(el.dataset.id)}/pay`, { user_name: user().name });
        toast('Fine payment recorded as Paid.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'reserve-book-dialog': (el) => reserveBookDialog(el.dataset.id),
    'submit-reservation': async () => {
      const memberId = $('r-member').value;
      const bookId = $('r-book').value;
      try {
        await api.post('/reservations', { memberId, bookId, user_name: user().name });
        dialog.close();
        toast('Reservation request created.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'approve-res': async (el) => {
      try {
        await api.patch(`/reservations/${encodeURIComponent(el.dataset.id)}`, { status: 'Approved', user_name: user().name });
        toast('Reservation approved!', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'cancel-res': async (el) => {
      try {
        await api.patch(`/reservations/${encodeURIComponent(el.dataset.id)}`, { status: 'Cancelled', user_name: user().name });
        toast('Reservation cancelled.', 'info');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'complete-res': async (el) => {
      try {
        await api.patch(`/reservations/${encodeURIComponent(el.dataset.id)}`, { status: 'Completed', user_name: user().name });
        toast('Reservation marked as fulfilled.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    'save-settings': async () => {
      const fineVal = $('cfg-fine').value;
      const borrowVal = $('cfg-borrow-days').value;
      const libVal = $('cfg-lib-name').value.trim();
      try {
        await api.post('/settings', {
          fine_per_day: fineVal,
          default_borrow_days: borrowVal,
          library_name: libVal
        });
        toast('Settings updated in database.', 'success');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    },
    export: async () => {
      try {
        const payload = await api.get('/export');
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `shelfwise-backup-${today()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('Database backup exported as JSON.', 'success');
      } catch (err) { toast(err.message, 'error'); }
    },
    reset: async () => {
      if (!confirm('CAUTION: Are you sure you want to reset the SQLite database back to original demo seed data?')) return;
      try {
        await api.post('/reset', {});
        toast('Database reset to original seed state.', 'info');
        await loadInitialData();
      } catch (err) { toast(err.message, 'error'); }
    }
  };

  /* =====================================================================
     11. EVENT LISTENERS
     ===================================================================== */
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.account')) closeAccount();

    const hit = e.target.closest('[data-hit]');
    if (hit) return pickHit(Number(hit.dataset.hit));

    const nav = e.target.closest('[data-nav]');
    if (nav) return go(nav.dataset.nav);

    const act = e.target.closest('[data-act]');
    if (act && actions[act.dataset.act]) return actions[act.dataset.act](act);

    if (e.target === $('dialog-overlay')) dialog.close();
    if (e.target === $('search-overlay')) closeSearch();
    if (e.target === $('scrim')) closeSidebar();
  });

  function refreshBookRows() {
    const body = $('book-rows');
    if (body) body.innerHTML = bookRows(filteredBooks());
  }

  document.addEventListener('input', (e) => {
    if (e.target.id === 'book-q') refreshBookRows();
    if (e.target.id === 'search-input') runSearch();
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'book-cat' || e.target.id === 'book-sort') refreshBookRows();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
    if (e.key === 'Escape') { dialog.close(); closeSearch(); closeAccount(); closeSidebar(); return; }
    if ($('search-overlay').classList.contains('open') && searchHits.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); searchIndex = (searchIndex + 1) % searchHits.length; paintSearch(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); searchIndex = (searchIndex - 1 + searchHits.length) % searchHits.length; paintSearch(); }
      else if (e.key === 'Enter') { e.preventDefault(); pickHit(searchIndex); }
    } else if (e.key === 'Enter' && $('dialog-overlay').classList.contains('open') && e.target.matches('input')) {
      const primary = $('dialog-foot').querySelector('.btn-solid');
      if (primary) primary.click();
    }
  });

  /* =====================================================================
     12. BOOT
     ===================================================================== */
  async function boot() {
    let theme = 'light';
    try {
      theme = localStorage.getItem(THEME_KEY) || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } catch (_) {}
    applyTheme(theme);

    // Initial render with loading state
    render();

    // Fetch live data from backend & database
    await loadInitialData();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
