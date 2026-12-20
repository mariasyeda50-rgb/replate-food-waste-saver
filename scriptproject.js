// --- INITIAL APPLICATION STATE ---
const state = {
  role: 'student', // 'student' | 'ngo' | 'vendor' | 'admin'
  activeFilter: 'ALL',
  starredVendors: ['Al-Madina Hostel Mess', 'Crust & Crumb Bakery'],
  noShowStrikes: 0,
  blockedUntil: null,
  ngoVerified: false, // Becomes true when Admin approves the NGO request
  activeBooking: null, // { foodId, title, vendor, code, isFree }
  alerts: [
    '⭐ Al-Madina Hostel Mess just listed Chicken Biryani at 60% off!',
    '⭐ Crust & Crumb Bakery added 2 Mystery Rescue Bags.'
  ],
  pendingApplications: [
    {
      id: 1,
      name: 'Ayesha Tariq',
      roleType: 'Customer (Student)',
      meta: 'LGU Roll #204 • ayesha@lgu.edu.pk',
      status: 'pending'
    },
    {
      id: 2,
      name: 'Bismillah Bakers & Sweets',
      roleType: 'Vendor',
      meta: 'Main Blvd, DHA Lahore • Food License #PK-8821',
      status: 'pending'
    },
    {
      id: 3,
      name: 'Rizq-e-Halal Welfare Foundation',
      roleType: 'Verified NGO',
      meta: 'Reg #NGO-4491 • Shelter & Ration Drive',
      status: 'pending'
    }
  ],
  listings: [
    {
      id: 101,
      vendor: 'Al-Madina Hostel Mess',
      distance: '0.3 km',
      coords: { x: 35, y: 40 },
      title: 'Chicken Biryani & Raita Box',
      category: 'Desi/Meal',
      isMystery: false,
      isNGOFree: false,
      origPrice: 400,
      price: 150,
      qty: 4,
      secondsLeft: 42 * 60,
      escalated: false
    },
    {
      id: 102,
      vendor: 'Crust & Crumb Bakery',
      distance: '0.6 km',
      coords: { x: 68, y: 32 },
      title: 'Bakery Mystery Rescue Bag (Assorted)',
      category: 'Bakery',
      isMystery: true,
      isNGOFree: false,
      origPrice: 650,
      price: 220,
      qty: 2,
      secondsLeft: 14 * 60, // Will auto-escalate to Free NGO mode below 15 mins!
      escalated: false
    },
    {
      id: 103,
      vendor: 'Lahore Tikka & Karahi House',
      distance: '0.9 km',
      coords: { x: 72, y: 70 },
      title: 'Bulk Daal Chawal & Naan (15 Meals)',
      category: 'Veg',
      isMystery: false,
      isNGOFree: true,
      origPrice: 2200,
      price: 0,
      qty: 1,
      secondsLeft: 55 * 60,
      escalated: false
    },
    {
      id: 104,
      vendor: 'Campus Grill Cafe',
      distance: '0.2 km',
      coords: { x: 28, y: 68 },
      title: 'Grilled Zinger Wrap & Fries',
      category: 'Non-Veg',
      isMystery: false,
      isNGOFree: false,
      origPrice: 500,
      price: 200,
      qty: 1, // Tests No Double Booking lock
      secondsLeft: 28 * 60,
      escalated: false
    }
  ]
};

// --- DOM ELEMENTS ---
const foodGrid = document.getElementById('foodGrid');
const statusBar = document.getElementById('statusBar');
const activeBookingBox = document.getElementById('activeBookingBox');
const alertList = document.getElementById('alertList');
const alertCount = document.getElementById('alertCount');
const toastEl = document.getElementById('toast');

// --- HELPER FUNCTIONS ---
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

// --- AUTO-CHARITY ESCALATION & EXPIRY ENGINE ---
function tickTimers() {
  let changed = false;

  state.listings = state.listings.filter(item => {
    item.secondsLeft -= 1;

    // Auto-Charity Escalation in final 15 minutes (900 seconds)
    if (!item.isNGOFree && !item.escalated && item.secondsLeft > 0 && item.secondsLeft <= 15 * 60) {
      item.isNGOFree = true;
      item.price = 0;
      item.escalated = true;
      pushAlert(`💚 Auto-Escalated: "${item.title}" at ${item.vendor} is now FREE (Rs. 0) for Verified NGOs!`);
      changed = true;
    }

    // Remove expired food automatically so nobody gets stale food
    if (item.secondsLeft <= 0) {
      changed = true;
      return false;
    }
    return true;
  });

  renderFoodGrid();
  if (changed) renderMap();
}

function pushAlert(text) {
  state.alerts.unshift(text);
  renderAlerts();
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
    statusBar.innerHTML = `
      <span>🎓 <strong>Student Mode:</strong> 50%–70% off self-pickup deals • Limit: 1 active reservation • Strikes: ${state.noShowStrikes}/2</span>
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
    const discountPct = item.origPrice > 0
      ? Math.round(((item.origPrice - item.price) / item.origPrice) * 100)
      : 100;

    // Determine button eligibility by role & safety rules
    let btnLabel = '⚡ Claim in 1 Click';
    let btnDisabled = false;
    let btnClass = item.isNGOFree ? 'btn btn-ngo' : 'btn btn-primary';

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
              ${item.isNGOFree ? '<span class="pill ngo">💚 Free NGO</span>' : `<span class="pill">${discountPct}% OFF</span>`}
              ${isUrgent ? '<span class="pill urgent">Final 15m</span>' : ''}
            </div>
            <button class="star-btn ${isStarred ? 'starred' : ''}" onclick="toggleStar('${item.vendor}')" title="Star Favorite Vendor">
              ★
            </button>
          </div>

          <h3 class="food-title">${item.title}</h3>
          <p class="vendor-meta">🏪 ${item.vendor} • 📍 ${item.distance}</p>
        </div>

        <div>
          <div class="price-timer-row">
            <div class="price-box">
              <span class="orig">Rs. ${item.origPrice}</span>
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
      <p class="muted">No active meal reserved. Tap <strong>Claim in 1 Click</strong> on any listing to get your 4-digit pickup code.</p>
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
        • ⏳ ${formatTime(item.secondsLeft)} left (${item.qty} available)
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

  tbody.innerHTML = state.pendingApplications.map(app => {
    const statusClass =
      app.status === 'approved' ? 'status-approved' :
      app.status === 'rejected' ? 'status-rejected' : 'status-pending';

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
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// --- USER & ADMIN ACTIONS ---
window.claimItem = function (id) {
  if (isUserBlocked()) return;

  // Simulated atomic database lock check to prevent double-booking
  const item = state.listings.find(x => x.id === id);
  if (!item || item.qty <= 0 || item.secondsLeft <= 0) {
    showToast('⚠️ Sorry! Another user just claimed the last portion.');
    renderFoodGrid();
    return;
  }

  if (state.role === 'student' && state.activeBooking) {
    showToast('⚠️ Students can only reserve 1 active meal at a time.');
    return;
  }

  if (item.isNGOFree && state.role === 'ngo' && !state.ngoVerified) {
    showToast('⚠️ Your NGO account must be accepted by Admin before claiming donations.');
    return;
  }

  // Decrement stock & issue 4-digit pickup code
  item.qty -= 1;
  const code = Math.floor(1000 + Math.random() * 9000);

  state.activeBooking = {
    foodId: item.id,
    title: item.title,
    vendor: item.vendor,
    code: String(code),
    isFree: item.isNGOFree
  };

  showToast(`🎉 Reserved! Your 4-digit pickup code is ${code}`);
  renderFoodGrid();
  renderBooking();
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
  renderFoodGrid();
};

window.completePickupAndRate = function () {
  const rating = prompt('Rate food freshness after pickup (1 to 5 stars):', '5');
  if (rating) {
    showToast(`⭐ Thanks! Freshness rated ${rating}/5. Zero food wasted!`);
    state.activeBooking = null;
    renderBooking();
    renderFoodGrid();
  }
};

window.cancelBooking = function () {
  if (!state.activeBooking) return;
  const item = state.listings.find(x => x.id === state.activeBooking.foodId);
  if (item) item.qty += 1;
  state.activeBooking = null;
  showToast('Reservation cancelled and meal returned to live feed.');
  renderBooking();
  renderFoodGrid();
};

window.resetStrikes = function () {
  state.noShowStrikes = 0;
  state.blockedUntil = null;
  renderStatusBar();
  renderFoodGrid();
  showToast('Account strikes reset.');
};

window.updateApplicationStatus = function (id, newStatus) {
  const app = state.pendingApplications.find(item => item.id === id);
  if (!app) return;
  app.status = newStatus;

  if (app.roleType === 'Verified NGO') {
    state.ngoVerified = newStatus === 'approved';
  }

  showToast(`${app.name} marked as ${newStatus.toUpperCase()}.`);
  renderAdminTable();
  renderStatusBar();
  renderFoodGrid();
};

// --- EVENT LISTENERS ---
document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.role = btn.dataset.role;

    const vendorTabBtn = document.getElementById('vendorTabBtn');
    const adminTabBtn = document.getElementById('adminTabBtn');

    vendorTabBtn.classList.toggle('hidden', state.role !== 'vendor');
    adminTabBtn.classList.toggle('hidden', state.role !== 'admin');

    if (state.role === 'vendor') {
      vendorTabBtn.click();
    } else if (state.role === 'admin') {
      adminTabBtn.click();
    } else {
      document.querySelector('[data-view="feedView"]').click();
    }

    renderStatusBar();
    renderFoodGrid();
  });
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    document.getElementById(btn.dataset.view).classList.add('active');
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
document.getElementById('registerForm').addEventListener('submit', e => {
  e.preventDefault();

  const name = document.getElementById('regName').value.trim();
  const roleType = document.getElementById('regRole').value;
  const meta = document.getElementById('regMeta').value.trim();

  if (!name || !meta) return;

  state.pendingApplications.unshift({
    id: Date.now(),
    name,
    roleType,
    meta,
    status: 'pending'
  });

  renderAdminTable();
  e.target.reset();
  showToast(`📝 Application submitted for ${name} (${roleType}). Check Admin tab to approve!`);
});

// Vendor: Publish New Listing
document.getElementById('postFoodForm').addEventListener('submit', e => {
  e.preventDefault();
  const vendor = document.getElementById('vendorName').value.trim();
  const type = document.getElementById('listingType').value;
  const category = document.getElementById('foodCategory').value;
  const title = document.getElementById('foodTitle').value.trim();
  const origPrice = Number(document.getElementById('origPrice').value);
  const isNGOFree = type === 'ngo';
  const price = isNGOFree ? 0 : Number(document.getElementById('discPrice').value);
  const qty = Number(document.getElementById('foodQty').value);
  const mins = Math.min(120, Math.max(10, Number(document.getElementById('pickupMins').value)));

  const newListing = {
    id: Date.now(),
    vendor,
    distance: '0.4 km',
    coords: { x: 20 + Math.floor(Math.random() * 60), y: 20 + Math.floor(Math.random() * 60) },
    title,
    category,
    isMystery: type === 'mystery',
    isNGOFree,
    origPrice,
    price,
    qty,
    secondsLeft: mins * 60,
    escalated: false
  };

  state.listings.unshift(newListing);

  if (state.starredVendors.includes(vendor)) {
    pushAlert(`⭐ ${vendor} just posted "${title}" (${isNGOFree ? 'Free NGO' : 'Rs. ' + price})!`);
  }

  e.target.reset();
  renderFoodGrid();
  renderMap();
  showToast('✅ Surplus listing published live!');
});

// Vendor: Verify 4-digit Pickup Code
document.getElementById('verifyCodeBtn').addEventListener('click', () => {
  const entered = document.getElementById('verifyCodeInput').value.trim();
  const resEl = document.getElementById('verifyResult');

  if (state.activeBooking && entered === state.activeBooking.code) {
    resEl.innerHTML = `<p style="color:var(--primary);font-weight:700;">✅ Valid Code! Hand over "${state.activeBooking.title}".</p>`;
    state.activeBooking = null;
    renderBooking();
  } else {
    resEl.innerHTML = `<p style="color:var(--danger);font-weight:700;">❌ Invalid or expired pickup code.</p>`;
  }
});

// Demo Edge-Case Simulators
document.getElementById('fastForwardBtn').addEventListener('click', () => {
  state.listings.forEach(item => { item.secondsLeft -= 10 * 60; });
  tickTimers();
  showToast('⏩ Fast-forwarded all timers by 10 minutes!');
});

document.getElementById('simulateNoShowBtn').addEventListener('click', () => {
  state.noShowStrikes += 1;
  if (state.noShowStrikes >= 2) {
    state.blockedUntil = Date.now() + 24 * 60 * 60 * 1000;
    state.activeBooking = null;
    renderBooking();
  }
  renderStatusBar();
  renderFoodGrid();
  showToast(`⚠️ No-show recorded (${state.noShowStrikes}/2 strikes).`);
});

// --- BOOTSTRAP ---
renderStatusBar();
renderFoodGrid();
renderBooking();
renderAlerts();
renderMap();
renderAdminTable();
setInterval(tickTimers, 1000);