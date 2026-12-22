const UI_STATE_KEY = 'replate_ui_state';
const BOOKINGS_STORAGE_KEY = 'replate_bookings_by_account';
const RAILWAY_ORIGIN = 'https://replate-food-waste-saver-production.up.railway.app';

const API_BASE =
  window.location.hostname.endsWith('.up.railway.app') ||
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'
    ? ''
    : RAILWAY_ORIGIN;

async function apiRequest(path, { method = 'GET', body } = {}) {
  const options = {
    method,
    headers: {},
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, options);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');

  if (!res.ok) {
    const serverMessage =
      (typeof data === 'object' && data && (data.error || data.message)) ||
      (typeof data === 'string' && data.trim()) ||
      `Request failed (${res.status})`;
    const err = new Error(serverMessage);
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data;
}

// --- MAPPERS (PostgreSQL snake_case -> UI shape) ---
function mapListing(row) {
  const expiresMs = row.expires_at ? new Date(row.expires_at).getTime() : Date.now();
  const secondsLeft = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
  const idNum = Number(row.id) || 1;
  const price = Number(row.price ?? row.discounted_price) || 0;
  const rawOrig = Number(row.orig_price ?? row.original_price ?? price) || price;
  const origPrice = rawOrig > 0 ? rawOrig : price;

  return {
    id: row.id,
    vendor: row.vendor,
    distance: row.distance || `${(0.2 + ((idNum * 7) % 8) / 10).toFixed(1)} km`,
    coords: {
      x: 20 + ((idNum * 29) % 60),
      y: 22 + ((idNum * 37) % 56),
    },
    title: row.title,
    category: row.category,
    isMystery: Boolean(row.is_mystery),
    isNGOFree: Boolean(row.is_ngo_free),
    origPrice,
    price,
    qty: Number(row.qty) || 0,
    expiresAt: row.expires_at || null,
    secondsLeft,
    escalated: Boolean(row.is_ngo_free && secondsLeft <= 15 * 60),
  };
}

function mapApplication(row) {
  return {
    id: row.id,
    name: row.name,
    roleType: row.role_type,
    meta: row.meta || '',
    status: row.status || 'pending',
  };
}

// --- PER-ACCOUNT BOOKING STORAGE HELPERS ---
function getCurrentAccountKey() {
  if (state.role === 'ngo') return 'ngo_account';
  if (state.activeStudent?.id) return `student_${state.activeStudent.id}`;
  return 'default_student';
}

function loadBookingsMap() {
  try {
    const raw = localStorage.getItem(BOOKINGS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveBookingsMap(map) {
  try {
    localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function getActiveBooking() {
  return state.bookingsByAccount[getCurrentAccountKey()] || null;
}

function setActiveBooking(booking) {
  const key = getCurrentAccountKey();
  if (booking) {
    state.bookingsByAccount[key] = booking;
  } else {
    delete state.bookingsByAccount[key];
  }
  state.activeBooking = state.bookingsByAccount[key] || null;
  saveBookingsMap(state.bookingsByAccount);
}

// --- STATE ---
const state = {
  role: 'student',
  activeStudent: null, // { id, name, meta }
  activeFilter: 'ALL',
  starredVendors: ['Al-Madina Hostel Mess', 'Crust & Crumb Bakery'],
  noShowStrikes: 0,
  blockedUntil: null,
  ngoVerified: false,
  bookingsByAccount: loadBookingsMap(),
  activeBooking: null,
  alerts: [],
  pendingApplications: [],
  listings: [],
};

function saveUiState() {
  try {
    localStorage.setItem(UI_STATE_KEY, JSON.stringify({
      role: state.role,
      activeStudent: state.activeStudent,
      activeView: document.querySelector('.view-section.active')?.id || 'feedView',
      starredVendors: state.starredVendors,
      noShowStrikes: state.noShowStrikes,
      blockedUntil: state.blockedUntil,
    }));
  } catch {
    // Ignore storage errors
  }
}

function restoreUiState() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_STATE_KEY) || 'null');
    if (!saved) return null;
    if (saved.role) state.role = saved.role;
    if (saved.activeStudent) state.activeStudent = saved.activeStudent;
    if (Array.isArray(saved.starredVendors)) state.starredVendors = saved.starredVendors;
    if (typeof saved.noShowStrikes === 'number') state.noShowStrikes = saved.noShowStrikes;
    state.blockedUntil = saved.blockedUntil || null;
    return saved.activeView || 'feedView';
  } catch {
    return null;
  }
}

// --- DOM ELEMENTS ---
const foodGrid = document.getElementById('foodGrid');
const statusBar = document.getElementById('statusBar');
const activeBookingBox = document.getElementById('activeBookingBox');
const alertList = document.getElementById('alertList');
const alertCount = document.getElementById('alertCount');
const toastEl = document.getElementById('toast');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 3200);
}

function formatTime(totalSeconds) {
  if (totalSeconds <= 0) return 'Expired';
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function isUserBlocked() {
  return state.blockedUntil && Date.now() < state.blockedUntil;
}

function pushAlert(text) {
  state.alerts.unshift(text);
  renderAlerts();
}

// --- DATA SYNC ---
async function syncListingsFromServer() {
  try {
    const rows = await apiRequest('/api/listings');
    state.listings = Array.isArray(rows) ? rows.map(mapListing) : [];
    renderFoodGrid();
    renderMap();
  } catch (err) {
    showToast(`⚠️ Failed to load listings: ${err.message}`);
  }
}

async function syncApplicationsFromServer() {
  try {
    const rows = await apiRequest('/api/applications');
    state.pendingApplications = Array.isArray(rows) ? rows.map(mapApplication) : [];
    state.ngoVerified = state.pendingApplications.some(
      a => a.roleType === 'Verified NGO' && a.status === 'approved'
    );
    renderAdminTable();
    renderStatusBar();
    renderFoodGrid();
  } catch (err) {
    showToast(`⚠️ Failed to load applications: ${err.message}`);
  }
}

// --- AUTO-CHARITY ESCALATION & EXPIRY ENGINE ---
function tickTimers() {
  let changed = false;

  state.listings = state.listings.filter(item => {
    item.secondsLeft = Math.max(0, item.secondsLeft - 1);

    if (!item.isNGOFree && !item.escalated && item.secondsLeft > 0 && item.secondsLeft <= 15 * 60) {
      item.isNGOFree = true;
      item.price = 0;
      item.escalated = true;
      pushAlert(`💚 Auto-Escalated: "${item.title}" at ${item.vendor} is now FREE (Rs. 0) for Verified NGOs!`);
      changed = true;
    }

    if (item.secondsLeft <= 0) {
      changed = true;
      return false;
    }
    return true;
  });

  renderFoodGrid();
  if (changed) renderMap();
}

// --- RENDER FUNCTIONS ---
function renderStatusBar() {
  if (isUserBlocked()) {
    statusBar.className = 'status-bar blocked';
    statusBar.innerHTML = `
      <span>⛔ <strong>Account Suspended (24 Hours):</strong> Blocked due to 2 no-shows on reserved pickups.</span>
      <button class="link-btn" onclick="resetStrikes()">Reset Demo Block</button>
    `;
    return;
  }

  statusBar.className = 'status-bar';
  if (state.role === 'student') {
    const who = state.activeStudent
      ? `${state.activeStudent.name} (ID: ${state.activeStudent.meta})`
      : 'Demo Student';
    statusBar.innerHTML = `
      <span>🎓 <strong>Student Mode (${who}):</strong> 50%–70% off self-pickup deals • Limit: 1 active reservation • Strikes: ${state.noShowStrikes}/2</span>
      <span>Safety Rule: Pick up before timer hits 00:00</span>
    `;
  } else if (state.role === 'ngo') {
    statusBar.innerHTML = `
      <span>🤝 <strong>NGO Coordinator Mode:</strong> Eligible for Rs. 0 bulk charity batches & auto-escalated surplus meals.</span>
      <span>Verification Status: ${state.ngoVerified ? '✅ Admin Verified' : '⏳ Pending Admin Approval (Approve in Admin Tab)'}</span>
    `;
  } else if (state.role === 'vendor') {
    statusBar.innerHTML = `
      <span>🏪 <strong>Vendor Portal:</strong> Post leftover deals (max 2-hr timer) or verify 4-digit buyer/NGO pickup codes.</span>
      <span>Auto-Charity Escalation: Active (<15 mins)</span>
    `;
  } else if (state.role === 'admin') {
    statusBar.innerHTML = `
      <span>🛡️ <strong>Admin Console:</strong> Verify new Customer, Vendor, and NGO accounts before granting full access.</span>
      <span>NGO Verification Gate: Active</span>
    `;
  }
}

function renderFoodGrid() {
  const filtered = state.listings.filter(item => {
    if (state.activeFilter === 'ALL') return true;
    if (state.activeFilter === 'NGO') return item.isNGOFree;
    if (state.activeFilter === 'Mystery') return item.isMystery;
    if (state.activeFilter === 'STARRED') return state.starredVendors.includes(item.vendor);
    return item.category === state.activeFilter;
  });

  if (filtered.length === 0) {
    foodGrid.innerHTML = `<div class="card"><p class="muted">No active meals match this filter right now.</p></div>`;
    return;
  }

  foodGrid.innerHTML = filtered.map(item => {
    const isStarred = state.starredVendors.includes(item.vendor);
    const isUrgent = item.secondsLeft <= 15 * 60;
    const hasDiscount = !item.isNGOFree && item.origPrice > item.price;
    const discountPct = hasDiscount && item.origPrice > 0
      ? Math.round(((item.origPrice - item.price) / item.origPrice) * 100)
      : 0;

    let btnLabel = '⚡ Claim in 1 Click';
    let btnDisabled = false;
    const btnClass = item.isNGOFree ? 'btn btn-ngo' : 'btn btn-primary';

    if (item.qty <= 0) {
      btnLabel = 'Sold Out / Claimed';
      btnDisabled = true;
    } else if (isUserBlocked()) {
      btnLabel = 'Account Blocked (24h)';
      btnDisabled = true;
    } else if (item.isNGOFree && state.role === 'student') {
      btnLabel = 'Verified NGOs Only (Rs. 0)';
      btnDisabled = true;
    } else if (!item.isNGOFree && state.role === 'ngo') {
      btnLabel = 'Student Paid Deal';
      btnDisabled = true;
    } else if (item.isNGOFree && state.role === 'ngo' && !state.ngoVerified) {
      btnLabel = 'Awaiting Admin NGO Approval';
      btnDisabled = true;
    } else if (state.role === 'vendor' || state.role === 'admin') {
      btnLabel = state.role === 'admin' ? 'Admin Preview Only' : 'Vendor View Only';
      btnDisabled = true;
    } else if (state.activeBooking && state.role === 'student') {
      btnLabel = '1 Active Meal Limit Reached';
      btnDisabled = true;
    }

    return `
      <article class="food-card ${item.isNGOFree ? 'ngo-mode' : ''} ${item.isMystery ? 'mystery-mode' : ''}">
        <div>
          <div class="card-top">
            <div class="tag-row">
              <span class="pill">${item.category}</span>
              ${item.isMystery ? '<span class="pill mystery">🎁 Mystery Bag</span>' : ''}
              ${item.isNGOFree ? '<span class="pill ngo">💚 Free NGO</span>' : (hasDiscount ? `<span class="pill">${discountPct}% OFF</span>` : '')}
              ${isUrgent ? '<span class="pill urgent">Final 15m</span>' : ''}
            </div>
            <button class="star-btn ${isStarred ? 'starred' : ''}" onclick="toggleStar('${item.vendor.replace(/'/g, "\\'")}')" title="Star Favorite Vendor">
              ★
            </button>
          </div>

          <h3 class="food-title">${item.title}</h3>
          <p class="vendor-meta">🏪 ${item.vendor} • 📍 ${item.distance}</p>
        </div>

        <div>
          <div class="price-timer-row">
            <div class="price-box">
              ${hasDiscount ? `<span class="orig">Rs. ${item.origPrice}</span>` : ''}
              <span class="final ${item.isNGOFree ? 'free' : ''}">
                ${item.isNGOFree ? 'Rs. 0 (FREE)' : `Rs. ${item.price}`}
              </span>
            </div>
            <div class="timer-box">
              ⏳ ${formatTime(item.secondsLeft)}
            </div>
          </div>

          <p class="qty-note">Remaining portions: <strong>${item.qty}</strong></p>

          <button class="${btnClass}" ${btnDisabled ? 'disabled' : ''} onclick="claimItem(${item.id})">
            ${btnLabel}
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function renderBooking() {
  if (!state.activeBooking) {
    activeBookingBox.innerHTML = `
      <p class="muted">No active meal reserved for this account. Tap <strong>Claim in 1 Click</strong> on any listing to get your 4-digit pickup code.</p>
    `;
    return;
  }

  const b = state.activeBooking;
  activeBookingBox.innerHTML = `
    <div class="pickup-ticket">
      <span class="pill ${b.isFree ? 'ngo' : ''}">${b.isFree ? 'NGO Charity Claim' : 'Confirmed Reservation'}</span>
      <h4 style="margin-top:0.5rem;">${b.title}</h4>
      <p class="muted">${b.vendor}</p>
      <div class="pickup-code">${b.code}</div>
      <p style="font-size:0.78rem;">Show this 4-digit code at the counter before expiry.</p>
      <div class="ticket-actions">
        <button class="btn btn-primary" onclick="completePickupAndRate()">✅ Picked Up & Rate</button>
        <button class="btn btn-outline" onclick="cancelBooking()">Cancel</button>
      </div>
    </div>
  `;
}

function renderAlerts() {
  alertCount.textContent = state.alerts.length;
  if (state.alerts.length === 0) {
    alertList.innerHTML = `<li class="muted" style="border:none;">No new alerts from starred vendors.</li>`;
    return;
  }
  alertList.innerHTML = state.alerts.map(a => `<li>${a}</li>`).join('');
}

function renderMap() {
  const mapEl = document.getElementById('interactiveMap');
  if (!mapEl) return;
  mapEl.querySelectorAll('.vendor-pin').forEach(p => p.remove());

  state.listings.forEach(item => {
    const pin = document.createElement('button');
    pin.className = `vendor-pin ${item.isNGOFree ? 'free' : ''}`;
    pin.style.left = `${item.coords.x}%`;
    pin.style.top = `${item.coords.y}%`;
    pin.textContent = `${item.isNGOFree ? '💚' : '🍲'} ${item.vendor.split(' ')[0]}`;
    pin.onclick = () => {
      document.getElementById('mapSelectedCard').innerHTML = `
        <strong>${item.vendor}</strong> (${item.distance} away)<br/>
        Deal: <strong>${item.title}</strong> — ${item.isNGOFree ? 'Rs. 0 (NGO)' : 'Rs. ' + item.price}
- ⏳ ${formatTime(item.secondsLeft)} left (${item.qty} available)
      `;
    };
    mapEl.appendChild(pin);
  });
}

function renderAdminTable() {
  const tbody = document.getElementById('adminApplicationsBody');
  const badge = document.getElementById('pendingCountBadge');
  if (!tbody || !badge) return;

  const pendingCount = state.pendingApplications.filter(a => a.status === 'pending').length;
  badge.textContent = `${pendingCount} Pending`;

  if (state.pendingApplications.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">No applications yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.pendingApplications.map(app => {
    const statusClass =
      app.status === 'approved' ? 'status-approved' :
      app.status === 'rejected' ? 'status-rejected' : 'status-pending';

    const isStudent = String(app.roleType || '').toLowerCase().includes('student');
    const isActiveStudent = state.activeStudent && state.activeStudent.id === app.id;

    return `
      <tr>
        <td><strong>${app.name}</strong></td>
        <td><span class="pill">${app.roleType}</span></td>
        <td class="muted">${app.meta}</td>
        <td><span class="pill ${statusClass}">${app.status.toUpperCase()}</span></td>
        <td>
          <div class="action-row">
            <button class="btn btn-primary btn-sm" onclick="updateApplicationStatus(${app.id}, 'approved')">
              Accept
            </button>
            <button class="btn btn-danger-outline btn-sm" onclick="updateApplicationStatus(${app.id}, 'rejected')">
              Reject
            </button>
            ${isStudent && app.status === 'approved'
              ? `<button class="btn btn-outline btn-sm" onclick="switchActiveStudent(${app.id})">
                  ${isActiveStudent ? '✓ Active' : 'Use'}
                </button>`
              : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// --- USER & ADMIN ACTIONS ---
window.switchActiveStudent = function (id) {
  const app = state.pendingApplications.find(a => a.id === id);
  if (!app || app.status !== 'approved') {
    showToast('⚠️ Approve this student account first.');
    return;
  }
  state.activeStudent = { id: app.id, name: app.name, meta: app.meta };
  state.role = 'student';
  state.activeBooking = getActiveBooking();

  document.querySelectorAll('.role-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.role === 'student')
  );
  document.getElementById('vendorTabBtn')?.classList.add('hidden');
  document.getElementById('adminTabBtn')?.classList.add('hidden');
  document.querySelector('[data-view="feedView"]')?.click();

  saveUiState();
  renderStatusBar();
  renderBooking();
  renderFoodGrid();
  renderAdminTable();
  showToast(`Switched to student: ${app.name} (${app.meta})`);
};

window.claimItem = async function (id) {
  if (isUserBlocked()) return;

  const item = state.listings.find(x => x.id === id);
  if (!item || item.qty <= 0 || item.secondsLeft <= 0) {
    showToast('⚠️ Sorry! Another user just claimed the last portion.');
    renderFoodGrid();
    return;
  }

  if (state.role === 'student' && state.activeBooking) {
    showToast('⚠️ This student already has 1 active meal reserved.');
    return;
  }

  if (item.isNGOFree && state.role === 'ngo' && !state.ngoVerified) {
    showToast('⚠️ Your NGO account must be accepted by Admin before claiming donations.');
    return;
  }

  try {
    const result = await apiRequest('/api/bookings', {
      method: 'POST',
      body: { listingId: Number(id) },
    });

    const updatedListing = mapListing(result.listing);
    const idx = state.listings.findIndex(x => x.id === updatedListing.id);
    if (idx >= 0) state.listings[idx] = updatedListing;

    setActiveBooking({
      foodId: updatedListing.id,
      title: updatedListing.title,
      vendor: updatedListing.vendor,
      code: String(result.booking.code),
      isFree: updatedListing.isNGOFree,
    });

    showToast(`🎉 Reserved! Your 4-digit pickup code is ${result.booking.code}`);
    renderFoodGrid();
    renderBooking();
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
    await syncListingsFromServer();
  }
};

window.toggleStar = function (vendorName) {
  const idx = state.starredVendors.indexOf(vendorName);
  if (idx >= 0) {
    state.starredVendors.splice(idx, 1);
    showToast(`Removed ${vendorName} from favorites.`);
  } else {
    state.starredVendors.push(vendorName);
    showToast(`⭐ Starred ${vendorName}! You will get instant alerts.`);
  }
  saveUiState();
  renderFoodGrid();
};

window.completePickupAndRate = function () {
  const rating = prompt('Rate food freshness after pickup (1 to 5 stars):', '5');
  if (rating) {
    showToast(`⭐ Thanks! Freshness rated ${rating}/5. Zero food wasted!`);
    setActiveBooking(null);
    renderBooking();
    renderFoodGrid();
  }
};

window.cancelBooking = function () {
  if (!state.activeBooking) return;
  setActiveBooking(null);
  showToast('Local ticket cleared. Refreshing live stock...');
  renderBooking();
  syncListingsFromServer();
};

window.resetStrikes = function () {
  state.noShowStrikes = 0;
  state.blockedUntil = null;
  saveUiState();
  renderStatusBar();
  renderFoodGrid();
  showToast('Account strikes reset.');
};

window.updateApplicationStatus = async function (id, newStatus) {
  try {
    const updatedRow = await apiRequest(`/api/applications/${Number(id)}`, {
      method: 'PATCH',
      body: { status: newStatus },
    });
    const updated = mapApplication(updatedRow);
    const idx = state.pendingApplications.findIndex(item => item.id === updated.id);
    if (idx >= 0) state.pendingApplications[idx] = updated;

    state.ngoVerified = state.pendingApplications.some(
      a => a.roleType === 'Verified NGO' && a.status === 'approved'
    );

    if (newStatus !== 'approved' && state.activeStudent && state.activeStudent.id === updated.id) {
      state.activeStudent = null;
      state.activeBooking = getActiveBooking();
      saveUiState();
      renderBooking();
    }

    showToast(`${updated.name} marked as ${newStatus.toUpperCase()}.`);
    renderAdminTable();
    renderStatusBar();
    renderFoodGrid();
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
  }
};

// --- EVENT LISTENERS ---
document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.role = btn.dataset.role;
    state.activeBooking = getActiveBooking();

    const vendorTabBtn = document.getElementById('vendorTabBtn');
    const adminTabBtn = document.getElementById('adminTabBtn');

    vendorTabBtn.classList.toggle('hidden', state.role !== 'vendor');
    adminTabBtn.classList.toggle('hidden', state.role !== 'admin');

    if (state.role === 'vendor') {
      vendorTabBtn.click();
    } else if (state.role === 'admin') {
      adminTabBtn.click();
      syncApplicationsFromServer();
    } else {
      document.querySelector('[data-view="feedView"]').click();
    }

    renderStatusBar();
    renderBooking();
    renderFoodGrid();
    saveUiState();
  });
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    document.getElementById(btn.dataset.view).classList.add('active');
    saveUiState();
  });
});

document.querySelectorAll('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    state.activeFilter = chip.dataset.filter;
    renderFoodGrid();
  });
});

document.getElementById('clearAlertsBtn').addEventListener('click', () => {
  state.alerts = [];
  renderAlerts();
});

// Registration: Submit Customer, Vendor, or NGO Account for Admin Approval
document.getElementById('registerForm').addEventListener('submit', async e => {
  e.preventDefault();

  const name = document.getElementById('regName').value.trim();
  const roleType = document.getElementById('regRole').value;
  const meta = document.getElementById('regMeta').value.trim();

  if (!name || !meta) return;

  try {
    const createdRow = await apiRequest('/api/applications', {
      method: 'POST',
      body: { name, roleType, meta },
    });
    state.pendingApplications.unshift(mapApplication(createdRow));
    renderAdminTable();
    e.target.reset();
    showToast(`📝 Application submitted for ${name} (${roleType}). Check Admin tab to approve!`);
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
  }
});

// Vendor: Publish New Listing
document.getElementById('postFoodForm').addEventListener('submit', async e => {
  e.preventDefault();
  const vendor = document.getElementById('vendorName').value.trim();
  const type = document.getElementById('listingType').value;
  const category = document.getElementById('foodCategory').value;
  const title = document.getElementById('foodTitle').value.trim();
  const origPrice = Number(document.getElementById('origPrice').value) || 0;
  const isNGOFree = type === 'ngo';
  const discRaw = Number(document.getElementById('discPrice').value);
  const price = isNGOFree ? 0 : (Number.isFinite(discRaw) ? discRaw : origPrice);
  const safeOrigPrice = origPrice > 0 ? origPrice : price;
  const qty = Math.max(1, Number(document.getElementById('foodQty').value) || 1);
  const rawMins = Number(document.getElementById('pickupMins').value);
  const pickupMins = Math.min(120, Math.max(1, Number.isFinite(rawMins) && rawMins > 0 ? rawMins : 15));
  const expiresAt = new Date(Date.now() + pickupMins * 60 * 1000).toISOString();

  try {
    const createdRow = await apiRequest('/api/listings', {
      method: 'POST',
      body: {
        vendor,
        title,
        category,
        orig_price: safeOrigPrice,
        original_price: safeOrigPrice,
        price,
        discounted_price: price,
        qty,
        is_mystery: type === 'mystery',
        is_ngo_free: isNGOFree,
        pickup_minutes: pickupMins,
        window_minutes: pickupMins,
        expires_at: expiresAt,
      },
    });

    const newListing = mapListing(createdRow);
    state.listings.unshift(newListing);

    if (state.starredVendors.includes(vendor)) {
      pushAlert(`⭐ ${vendor} just posted "${title}" (${isNGOFree ? 'Free NGO' : 'Rs. ' + price})!`);
    }

    e.target.reset();
    document.getElementById('pickupMins').value = '15';
    renderFoodGrid();
    renderMap();
    showToast(`✅ Surplus listing published live (${pickupMins}m window)!`);
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
  }
});

// Vendor: Verify 4-digit Pickup Code (checks across ALL accounts)
document.getElementById('verifyCodeBtn').addEventListener('click', async () => {
  const entered = document.getElementById('verifyCodeInput').value.trim();
  const resEl = document.getElementById('verifyResult');

  if (!entered) {
    resEl.innerHTML = `<p style="color:var(--danger);font-weight:700;">❌ Please enter a 4-digit pickup code.</p>`;
    return;
  }

  try {
    const result = await apiRequest('/api/handover/verify', {
      method: 'POST',
      body: { code: entered },
    });

    resEl.innerHTML = `<p style="color:var(--primary);font-weight:700;">✅ Valid Code (${result.booking.code})! Handover completed.</p>`;

    const matchKey = Object.keys(state.bookingsByAccount).find(
      k => state.bookingsByAccount[k]?.code === entered
    );
    if (matchKey) {
      delete state.bookingsByAccount[matchKey];
      saveBookingsMap(state.bookingsByAccount);
      state.activeBooking = getActiveBooking();
      renderBooking();
    }

    await syncListingsFromServer();
    showToast('✅ Pickup verified and marked completed!');
  } catch (err) {
    resEl.innerHTML = `<p style="color:var(--danger);font-weight:700;">❌ ${err.message}</p>`;
  }
});

// Demo Edge-Case Simulators
document.getElementById('fastForwardBtn').addEventListener('click', async () => {
  try {
    const data = await apiRequest('/api/listings/fast-forward', {
      method: 'POST',
      body: { minutes: 10 },
    });
    if (Array.isArray(data.listings)) {
      state.listings = data.listings.map(mapListing);
      renderFoodGrid();
      renderMap();
    } else {
      await syncListingsFromServer();
    }
    showToast('⏩ Fast-forwarded all timers by 10 minutes (persisted in DB)!');
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
  }
});

document.getElementById('simulateNoShowBtn').addEventListener('click', () => {
  state.noShowStrikes += 1;
  if (state.noShowStrikes >= 2) {
    state.blockedUntil = Date.now() + 24 * 60 * 60 * 1000;
    setActiveBooking(null);
    renderBooking();
  }
  saveUiState();
  renderStatusBar();
  renderFoodGrid();
  showToast(`⚠️ No-show recorded (${state.noShowStrikes}/2 strikes).`);
});

// --- BOOTSTRAP ---
async function initApp() {
  const savedView = restoreUiState();
  state.activeBooking = getActiveBooking();

  if (savedView) {
    document.querySelectorAll('.role-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.role === state.role)
    );
    document.getElementById('vendorTabBtn')?.classList.toggle('hidden', state.role !== 'vendor');
    document.getElementById('adminTabBtn')?.classList.toggle('hidden', state.role !== 'admin');
    document.querySelectorAll('.tab-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.view === savedView)
    );
    document.querySelectorAll('.view-section').forEach(s =>
      s.classList.toggle('active', s.id === savedView)
    );
  }

  renderStatusBar();
  renderBooking();
  renderAlerts();
  await Promise.all([syncListingsFromServer(), syncApplicationsFromServer()]);
  setInterval(tickTimers, 1000);
}

initApp();
