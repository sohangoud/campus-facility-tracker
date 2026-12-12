const FIREBASE_DB_URL = 'https://campus-tracker-4b46b-default-rtdb.asia-southeast1.firebasedatabase.app';
let lastSubmittedTicket = null;
let cachedTickets = [];

// Screen Navigation Router
function navigateTo(viewId) {
  document.querySelectorAll('.view-screen').forEach(v => v.classList.remove('active'));
  const target = document.getElementById(viewId);
  if (target) target.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (viewId === 'view-home') {
    updateHubPulse();
  }
  if (viewId === 'view-track') {
    document.getElementById('trackErrorMsg').style.display = 'none';
  }
  if (viewId === 'view-staff' && document.getElementById('staffContent').style.display === 'block') {
    renderDashboard();
  }
}

// Dynamic Date-Stamped Ticket ID Generator (YYMMDD-XXX)
function generateTicketId() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `FAC-${yy}${mm}${dd}-${rand}`;
}

// Escape HTML safely when rendering user inputs
function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Firebase CRUD Helpers
async function getTickets() {
  const res = await fetch(`${FIREBASE_DB_URL}/tickets.json`);
  if (!res.ok) throw new Error('Network response failed');
  const data = await res.json();
  if (!data) return [];
  return Object.values(data).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

async function saveSingleTicket(ticket) {
  const res = await fetch(`${FIREBASE_DB_URL}/tickets/${ticket.ticketId}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ticket)
  });
  if (!res.ok) throw new Error('Failed to save ticket');
}

async function deleteTicket(ticketId) {
  if (!confirm('Delete ticket ' + ticketId + '?')) return;
  try {
    await fetch(`${FIREBASE_DB_URL}/tickets/${ticketId}.json`, { method: 'DELETE' });
    renderDashboard();
    updateHubPulse();
  } catch (err) {
    alert('Error deleting ticket. Please check your internet connection.');
  }
}

// Update Live Campus Pulse Telemetry on Opening Hub
async function updateHubPulse() {
  const statusLabel = document.getElementById('pulseSyncStatus');
  try {
    statusLabel.textContent = 'Syncing...';
    const tickets = await getTickets();
    const total = tickets.length;
    const resolved = tickets.filter(t => t.status === 'Resolved').length;
    const active = total - resolved;

    document.getElementById('hubTotalCount').textContent = total;
    document.getElementById('hubActiveCount').textContent = active;
    document.getElementById('hubResolvedCount').textContent = resolved;
    statusLabel.textContent = 'Live • Synced';
  } catch (err) {
    statusLabel.textContent = 'Offline Mode';
  }
}

// 1. Handle New Issue Submission -> Routes to Output Dashboard
document.getElementById('issueForm').addEventListener('submit', async function(e) {
  e.preventDefault();
  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  btn.textContent = 'Generating Ticket...';

  const ticketId = generateTicketId();
  const newTicket = {
    ticketId,
    reporter: document.getElementById('reporter').value.trim(),
    category: document.getElementById('category').value,
    building: document.getElementById('building').value,
    locationDetail: document.getElementById('locationDetail').value.trim(),
    description: document.getElementById('description').value.trim(),
    priority: document.getElementById('priority').value,
    status: 'Reported',
    staffNote: '',
    createdAt: new Date().toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }),
    timestamp: Date.now()
  };

  try {
    await saveSingleTicket(newTicket);
    lastSubmittedTicket = newTicket;

    document.getElementById('outTicketId').textContent = newTicket.ticketId;
    document.getElementById('outSummaryGrid').innerHTML = `
      <div class="detail-item"><span>Reported By</span><strong>${escapeHTML(newTicket.reporter)}</strong></div>
      <div class="detail-item"><span>Category</span><strong>${escapeHTML(newTicket.category)}</strong></div>
      <div class="detail-item"><span>Location</span><strong>${escapeHTML(newTicket.building)} (${escapeHTML(newTicket.locationDetail)})</strong></div>
      <div class="detail-item"><span>Urgency Level</span><strong>${escapeHTML(newTicket.priority)}</strong></div>
      <div class="detail-item"><span>Current Status</span><strong><span class="badge status-Reported">Reported</span></strong></div>
      <div class="detail-item"><span>Logged At</span><strong>${escapeHTML(newTicket.createdAt)}</strong></div>
      <div class="detail-item" style="grid-column: 1 / -1;"><span>Description</span><strong>${escapeHTML(newTicket.description)}</strong></div>
    `;

    this.reset();
    navigateTo('view-report-output');
  } catch (err) {
    alert('Could not submit ticket right now. Please verify your internet connection and try again.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit & Generate Ticket →';
  }
});

function copyTicketId() {
  const code = document.getElementById('outTicketId').textContent;
  navigator.clipboard.writeText(code).then(() => {
    const btn = document.querySelector('.copy-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy ID'; }, 1800);
  });
}

function openTrackFromReceipt() {
  if (!lastSubmittedTicket) return;
  renderTrackOutputDashboard(lastSubmittedTicket);
  navigateTo('view-track-output');
}

// 2. Handle Ticket Lookup -> Routes to Track Output Dashboard
async function handleTrackSubmit(e) {
  e.preventDefault();
  const query = document.getElementById('searchTicketInput').value.trim().toUpperCase();
  const errEl = document.getElementById('trackErrorMsg');
  const btn = document.getElementById('trackBtn');

  errEl.style.display = 'none';
  if (!query) return;

  btn.disabled = true;
  btn.textContent = 'Searching Database...';

  try {
    const tickets = await getTickets();
    const match = tickets.find(t => t.ticketId.toUpperCase() === query);

    if (!match) {
      errEl.innerHTML = `No ticket found matching <b>${escapeHTML(query)}</b>. Please check the ID and try again.`;
      errEl.style.display = 'block';
    } else {
      renderTrackOutputDashboard(match);
      navigateTo('view-track-output');
    }
  } catch (err) {
    errEl.textContent = 'Unable to reach database. Please check your connection.';
    errEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'View Live Status Dashboard →';
  }
}

function renderTrackOutputDashboard(ticket) {
  const statusClass = 'status-' + ticket.status.replace(/\s+/g, '');
  const isResolved = ticket.status === 'Resolved';

  document.getElementById('trackOutputCard').innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; border-bottom:1px solid var(--border); padding-bottom:1rem;">
      <div>
        <span style="font-size:0.8rem; color:var(--muted); font-weight:600; text-transform:uppercase;">Ticket Reference</span>
        <h2 style="margin:0.15rem 0 0; font-family:monospace; font-size:1.45rem;">${escapeHTML(ticket.ticketId)}</h2>
      </div>
      <span class="badge ${statusClass}" style="font-size:0.9rem; padding:0.35rem 0.9rem;">${escapeHTML(ticket.status)}</span>
    </div>

    <div class="stepper">
      <div class="step ${ticket.status === 'Reported' ? 'current' : 'done'}">1. Reported</div>
      <div class="step ${ticket.status === 'In Progress' ? 'current' : (isResolved ? 'done' : '')}">2. In Progress</div>
      <div class="step ${isResolved ? 'current' : ''}">3. Resolved</div>
    </div>

    <div class="detail-grid">
      <div class="detail-item"><span>Category</span><strong>${escapeHTML(ticket.category)}</strong></div>
      <div class="detail-item"><span>Location</span><strong>${escapeHTML(ticket.building)} — ${escapeHTML(ticket.locationDetail)}</strong></div>
      <div class="detail-item"><span>Reported By</span><strong>${escapeHTML(ticket.reporter)}</strong></div>
      <div class="detail-item"><span>Priority</span><strong>${escapeHTML(ticket.priority)}</strong></div>
      <div class="detail-item"><span>Reported On</span><strong>${escapeHTML(ticket.createdAt)}</strong></div>
      <div class="detail-item" style="grid-column: 1 / -1;"><span>Issue Description</span><strong>${escapeHTML(ticket.description)}</strong></div>
    </div>

    ${ticket.staffNote
      ? `<div style="padding:1rem; background:#eff6ff; border-left:4px solid var(--accent); border-radius:8px; margin-bottom:1.25rem;">
           <strong style="display:block; color:var(--primary); margin-bottom:0.25rem;">🛠️ Maintenance Technician Note</strong>
           <span>${escapeHTML(ticket.staffNote)}</span>
         </div>`
      : `<div style="padding:0.9rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; color:var(--muted); font-size:0.9rem; margin-bottom:1.25rem;">
           No technician notes added yet. Check back soon for maintenance updates.
         </div>`
    }

    <div style="display:flex; gap:0.75rem; flex-wrap:wrap;">
      <button class="btn" onclick="refreshTrackedTicket('${escapeHTML(ticket.ticketId)}')">🔄 Refresh Status</button>
      <button class="btn-outline" onclick="navigateTo('view-track')">🔎 Track Another Ticket</button>
      <button class="btn-outline" onclick="navigateTo('view-home')">Return to Hub</button>
    </div>
  `;
}

async function refreshTrackedTicket(ticketId) {
  try {
    const tickets = await getTickets();
    const match = tickets.find(t => t.ticketId === ticketId);
    if (match) renderTrackOutputDashboard(match);
  } catch (err) {
    alert('Could not refresh status right now.');
  }
}

// 3. Maintenance Staff Dashboard Logic
function unlockStaff() {
  const pin = document.getElementById('staffPinInput').value;
  if (pin === '2468') {
    document.getElementById('staffLoginCard').style.display = 'none';
    document.getElementById('staffContent').style.display = 'block';
    document.getElementById('pinError').style.display = 'none';
    renderDashboard();
  } else {
    document.getElementById('pinError').style.display = 'block';
  }
}

function lockStaff() {
  document.getElementById('staffLoginCard').style.display = 'block';
  document.getElementById('staffContent').style.display = 'none';
  document.getElementById('staffPinInput').value = '';
}

async function renderDashboard() {
  try {
    cachedTickets = await getTickets();
  } catch (err) {
    alert('Error loading tickets from database.');
    return;
  }

  document.getElementById('mTotal').textContent = cachedTickets.length;
  document.getElementById('mReported').textContent = cachedTickets.filter(t => t.status === 'Reported').length;
  document.getElementById('mProgress').textContent = cachedTickets.filter(t => t.status === 'In Progress').length;
  document.getElementById('mResolved').textContent = cachedTickets.filter(t => t.status === 'Resolved').length;

  const statusFilter = document.getElementById('filterStatus').value;
  const catFilter = document.getElementById('filterCategory').value;

  const filtered = cachedTickets.filter(t =>
    (statusFilter === 'All' || t.status === statusFilter) &&
    (catFilter === 'All' || t.category === catFilter)
  );

  const tbody = document.getElementById('issuesTableBody');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:1.5rem;">No issues match the current filter.</td></tr>`;
  } else {
    tbody.innerHTML = filtered.map(t => {
      const statusClass = 'status-' + t.status.replace(/\s+/g, '');
      return `
        <tr>
          <td><code>${escapeHTML(t.ticketId)}</code></td>
          <td>${escapeHTML(t.category)}</td>
          <td>${escapeHTML(t.building)} — ${escapeHTML(t.locationDetail)}</td>
          <td>${escapeHTML(t.priority)}</td>
          <td><span class="badge ${statusClass}">${escapeHTML(t.status)}</span></td>
          <td>${escapeHTML(t.reporter)}</td>
          <td><button class="btn-danger" onclick="deleteTicket('${escapeHTML(t.ticketId)}')">Delete</button></td>
        </tr>
      `;
    }).join('');
  }

  const select = document.getElementById('updateTicketSelect');
  if (cachedTickets.length === 0) {
    select.innerHTML = '<option value="">No tickets available</option>';
    document.getElementById('updateStaffNote').value = '';
  } else {
    select.innerHTML = cachedTickets.map(t => `<option value="${escapeHTML(t.ticketId)}">${escapeHTML(t.ticketId)} (${escapeHTML(t.reporter)} — ${escapeHTML(t.category)})</option>`).join('');
    loadSelectedTicketNote();
  }
}

function loadSelectedTicketNote() {
  const id = document.getElementById('updateTicketSelect').value;
  const match = cachedTickets.find(t => t.ticketId === id);
  if (match) {
    document.getElementById('updateStatusSelect').value = match.status;
    document.getElementById('updateStaffNote').value = match.staffNote || '';
  }
}

async function saveTicketUpdate() {
  const id = document.getElementById('updateTicketSelect').value;
  if (!id) return;
  const newStatus = document.getElementById('updateStatusSelect').value;
  const newNote = document.getElementById('updateStaffNote').value.trim();

  const match = cachedTickets.find(t => t.ticketId === id);
  if (match) {
    match.status = newStatus;
    match.staffNote = newNote;
    try {
      await saveSingleTicket(match);
      await renderDashboard();
      alert('Ticket ' + id + ' updated to "' + newStatus + '".');
    } catch (err) {
      alert('Failed to update ticket. Please try again.');
    }
  }
}

async function exportCSV() {
  const tickets = await getTickets();
  const headers = ['TicketID', 'Reporter', 'Category', 'Building', 'Location', 'Priority', 'Status', 'StaffNote', 'CreatedAt'];
  const rows = tickets.map(t => [
    t.ticketId, t.reporter, t.category, t.building, t.locationDetail, t.priority, t.status, t.staffNote, t.createdAt
  ].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(','));

  const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'campus_facility_issues.csv';
  a.click();
}

// Initialize live hub counters on page load
updateHubPulse();
