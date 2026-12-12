/*
  IMPORTANT: Add your Supabase project URL and anon/publishable key below.
  Do not put a Supabase service-role key in browser code.
*/
const SUPABASE_URL = "https://lvfoigphqwpqoapsbksf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_ipxiB_2Q53-FDnLUPNwh6A_HQtcpazC";
const FORMSPREE_ENDPOINT = "https://formspree.io/mvkrkwdr";
const LOCAL_REQUESTS_KEY = "lh_odd_jobs_my_reservations_v3";
const TIMES = ["4:30 PM", "5:00 PM", "5:30 PM", "Flexible (4:30–6:00 PM)"];

const dateSelect = document.getElementById("date-select");
const summaryText = document.getElementById("summary-text");
const availabilityStatus = document.getElementById("availability-status");
const statusText = document.getElementById("booking-status");
let selectedTime = "4:30 PM";
let latestCreated = null;
let supabaseClient = null;
let refreshChannel = null;

function databaseReady() {
  return SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("YOUR_SUPABASE") &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE");
}
if (databaseReady() && window.supabase) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

function dateISOFromSelect() { return dateSelect.value; }
function formatDate(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long", month: "short", day: "numeric", year: "numeric"
  });
}
function populateDates() {
  const allowed = [1, 4, 5]; // Monday, Thursday, Friday
  const cursor = new Date(); cursor.setHours(0,0,0,0);
  const end = new Date(2027, 2, 31);
  dateSelect.innerHTML = "";
  while (cursor <= end) {
    if (allowed.includes(cursor.getDay())) {
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth()+1).padStart(2,"0")}-${String(cursor.getDate()).padStart(2,"0")}`;
      const option = document.createElement("option");
      option.value = iso; option.textContent = formatDate(iso);
      dateSelect.appendChild(option);
    }
    cursor.setDate(cursor.getDate()+1);
  }
  updateSummary();
}
function updateSummary() {
  summaryText.textContent = dateSelect.value ? `${formatDate(dateISOFromSelect())} at ${selectedTime}` : "No available dates";
}
function getMyRequests() {
  try { return JSON.parse(localStorage.getItem(LOCAL_REQUESTS_KEY) || "[]"); }
  catch { return []; }
}
function saveMyRequests(rows) {
  localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(rows));
  renderMyRequests();
}
function setSelectedTime(button) {
  document.querySelectorAll(".time-btn").forEach(b => b.classList.toggle("selected", b === button));
  selectedTime = button.dataset.time;
  updateSummary();
  refreshAvailability();
}
document.querySelectorAll(".time-btn").forEach(button => button.addEventListener("click", () => setSelectedTime(button)));
dateSelect.addEventListener("change", () => { updateSummary(); refreshAvailability(); });

async function sendEmailNotification(payload) {
  try {
    const response = await fetch(FORMSPREE_ENDPOINT, {
      method: "POST", headers: {"Accept":"application/json","Content-Type":"application/json"},
      body: JSON.stringify(payload)
    });
    return response.ok;
  } catch (error) { console.error("Formspree notification failed", error); return false; }
}
async function getBookedTimes(date) {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient.from("booked_slots")
    .select("time").eq("booking_date", date);
  if (error) { console.error(error); throw error; }
  return (data || []).map(row => row.time);
}
async function refreshAvailability() {
  if (!dateSelect.value) return;
  const buttons = [...document.querySelectorAll(".time-btn")];
  if (!supabaseClient) {
    availabilityStatus.textContent = "Connect Supabase to enable shared, live availability. Booking is disabled until setup is complete.";
    buttons.forEach(b => b.disabled = true);
    document.getElementById("submit-btn").disabled = true;
    return;
  }
  try {
    const booked = await getBookedTimes(dateISOFromSelect());
    buttons.forEach(button => {
      const isBooked = booked.includes(button.dataset.time);
      button.hidden = isBooked;
      button.disabled = isBooked;
      button.title = isBooked ? "This time is already reserved" : "";
      if (isBooked && button.dataset.time === selectedTime) {
        const next = buttons.find(b => !b.disabled);
        if (next) setSelectedTime(next);
      }
    });
    const visibleSlots = buttons.filter(b => !b.hidden);
    availabilityStatus.textContent = visibleSlots.length ? "Availability is up to date." : "All times are booked for this date. Please choose another date.";
    document.getElementById("submit-btn").disabled = visibleSlots.length === 0;
  } catch {
    availabilityStatus.textContent = "Could not load availability. Please refresh and try again.";
    document.getElementById("submit-btn").disabled = true;
  }
}
function subscribeToAvailability() {
  // Poll the public availability-only view. Customer names and cancellation tokens
  // are never exposed to other visitors.
  if (!supabaseClient) return;
  window.setInterval(() => refreshAvailability(), 12000);
}
async function createReservation(payload) {
  // Unique index in Supabase is the final protection against two people booking at once.
  const cancelToken = crypto.randomUUID();
  const { data, error } = await supabaseClient.rpc("create_odd_job_reservation", {
    requested_date: payload.dateISO,
    requested_time: payload.time,
    customer_name: payload.name,
    supplied_cancel_token: cancelToken
  });
  if (error) {
    if (error.code === "23505") throw new Error("That time was just booked by someone else. Please choose another time.");
    throw new Error(error.message || "The reservation could not be saved. Please try again.");
  }
  return { id: data, cancelToken };
}
async function cancelReservation(id, token) {
  const { data, error } = await supabaseClient.rpc("cancel_odd_job_reservation", {
    reservation_id: id, supplied_cancel_token: token
  });
  if (error || !data) throw new Error("Cancellation could not be confirmed. Please contact us.");
  const remaining = getMyRequests().filter(item => item.id !== id);
  saveMyRequests(remaining);
  await sendEmailNotification({_subject:"CANCELED Odd Job Reservation", status:"CANCELED BY CLIENT", reservation_id:id});
  await refreshAvailability();
}
function renderMyRequests() {
  const container = document.getElementById("requests-list");
  const rows = getMyRequests();
  container.innerHTML = "";
  if (!rows.length) { container.innerHTML = '<p class="hint">No reservations on this device yet.</p>'; return; }
  rows.forEach(row => {
    const card = document.createElement("div"); card.className = "request-card";
    const info = document.createElement("div");
    const title = document.createElement("strong"); title.textContent = `${row.dateLabel} at ${row.time}`;
    const details = document.createElement("p"); details.textContent = `${row.name} · ${row.address}`;
    info.append(title, details);
    const cancel = document.createElement("button"); cancel.className = "cancel-btn"; cancel.type = "button"; cancel.textContent = "Cancel reservation";
    cancel.addEventListener("click", async () => {
      cancel.disabled = true; cancel.textContent = "Canceling…";
      try { await cancelReservation(row.id, row.cancelToken); }
      catch (error) { alert(error.message); cancel.disabled = false; cancel.textContent = "Cancel reservation"; }
    });
    card.append(info, cancel); container.append(card);
  });
}
document.getElementById("booking-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!supabaseClient) { statusText.textContent = "Booking is not configured yet. Please try again later."; return; }
  const submit = document.getElementById("submit-btn");
  submit.disabled = true; submit.textContent = "Checking availability…"; statusText.textContent = "";
  const payload = {
    dateISO: dateISOFromSelect(), date: formatDate(dateISOFromSelect()), time: selectedTime,
    name: document.getElementById("client-name").value.trim(),
    phone: document.getElementById("client-phone").value.trim(),
    address: document.getElementById("client-address").value.trim(),
    details: document.getElementById("job-description").value.trim()
  };
  let reservation = null;
  try {
    reservation = await createReservation(payload);
    const emailSent = await sendEmailNotification({
      _subject:`NEW Odd Job Reservation: ${payload.date} at ${payload.time}`,
      status:"NEW BOOKING REQUEST", date:payload.date, time:payload.time,
      name:payload.name, phone:payload.phone, address:payload.address, job:payload.details
    });
    if (!emailSent) {
      await supabaseClient.rpc("cancel_odd_job_reservation", {
        reservation_id: reservation.id, supplied_cancel_token: reservation.cancelToken
      });
      throw new Error("Your reservation was not completed because the notification could not be sent. Please try again.");
    }
    const mine = getMyRequests();
    mine.unshift({id:reservation.id, cancelToken:reservation.cancelToken, dateLabel:payload.date, time:payload.time, name:payload.name, address:payload.address});
    saveMyRequests(mine);
    latestCreated = reservation;
    const sms = `Hi! I'd like to book an odd job on ${payload.date} at ${payload.time}. Name: ${payload.name}. Phone: ${payload.phone}. Address: ${payload.address}. Job: ${payload.details}`;
    document.getElementById("text-link").href = `sms:?body=${encodeURIComponent(sms)}`;
    document.getElementById("modal-date-time").textContent = `${payload.date} at ${payload.time}`;
    document.getElementById("success-modal").classList.remove("hidden");
    document.getElementById("booking-form").reset();
    await refreshAvailability();
  } catch (error) {
    statusText.textContent = error.message || "Something went wrong. Please try again.";
  } finally {
    submit.disabled = false; submit.textContent = "Submit Booking Request";
    updateSummary();
  }
});
document.getElementById("modal-delete-btn").addEventListener("click", async () => {
  if (!latestCreated) return;
  const button = document.getElementById("modal-delete-btn");
  button.disabled = true;
  try {
    await cancelReservation(latestCreated.id, latestCreated.cancelToken);
    latestCreated = null;
    document.getElementById("success-modal").classList.add("hidden");
  } catch (error) { alert(error.message); }
  finally { button.disabled = false; }
});
document.getElementById("modal-done-btn").addEventListener("click", () => {
  document.getElementById("success-modal").classList.add("hidden"); latestCreated = null;
});
populateDates();
renderMyRequests();
refreshAvailability();
subscribeToAvailability();
