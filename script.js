// ---- jsonbin.io configuration ------------------------------------------------
// Base URL for jsonbin REST endpoints.
const JSONBIN_BASE_URL = "https://api.jsonbin.io/v3";

// Replace the placeholder below with your personal X-Master-Key from jsonbin.io.
// Never ship a real key in production JS - keep secrets on a secure backend service.
const JSONBIN_MASTER_KEY =
  "$2a$10$Jqx5AzLTrwUDNyGjLDbwKOrkN14YtCm/3D4bGHyxb0J8M3.tmoeve";

// Option 1: Paste an existing bin ID below.
// Option 2: Leave as 'YOUR_BIN_ID_HERE' and the app will create a new bin the first time
// it runs, storing the generated ID inside localStorage for reuse.
const JSONBIN_BIN_ID = "69180d2dd0ea881f40e97a35";

const LOCAL_STORAGE_BIN_KEY = "subscriptionTrackerBinId";
const DEFAULT_CURRENCY = "USD"; // Adjust if you prefer a different currency display.

// ---- App state ----------------------------------------------------------------
let subscriptions = [];
let editingId = null;
let currentBinId = null;

const form = document.getElementById("subscription-form");
const formTitle = document.getElementById("form-title");
const submitButton = document.getElementById("submit-button");
const cancelEditButton = document.getElementById("cancel-edit-button");
const statusBar = document.getElementById("status-message");
const tableBody = document.getElementById("subscriptions-body");

document.addEventListener("DOMContentLoaded", () => {
  initializeApp();
});

async function initializeApp() {
  if (
    !JSONBIN_MASTER_KEY ||
    JSONBIN_MASTER_KEY === "YOUR_JSONBIN_MASTER_KEY_HERE"
  ) {
    displayStatus(
      "Add your jsonbin X-Master-Key in script.js to sync data.",
      "info"
    );
  }

  try {
    await ensureBinExists();
    await loadSubscriptions();
  } catch (error) {
    displayStatus(error.message, "error");
  }
}

// Returns configured headers for every jsonbin request.
function buildHeaders() {
  return {
    "Content-Type": "application/json",
    "X-Master-Key": JSONBIN_MASTER_KEY,
  };
}

// Determines the bin ID to use (configured constant, stored value, or newly created).
async function ensureBinExists() {
  if (currentBinId) {
    return currentBinId;
  }

  if (JSONBIN_BIN_ID && JSONBIN_BIN_ID !== "YOUR_BIN_ID_HERE") {
    currentBinId = JSONBIN_BIN_ID;
    return currentBinId;
  }

  const storedBin = localStorage.getItem(LOCAL_STORAGE_BIN_KEY);
  if (storedBin) {
    currentBinId = storedBin;
    return currentBinId;
  }

  if (
    !JSONBIN_MASTER_KEY ||
    JSONBIN_MASTER_KEY === "YOUR_JSONBIN_MASTER_KEY_HERE"
  ) {
    throw new Error("Cannot auto-create a bin without a valid X-Master-Key.");
  }

  displayStatus("Creating a new jsonbin container...", "info");
  const response = await fetch(`${JSONBIN_BASE_URL}/b`, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify([]),
  });

  if (!response.ok) {
    throw new Error("Unable to create jsonbin. Double-check your key.");
  }

  const payload = await response.json();
  currentBinId = payload.metadata?.id || payload.id;
  localStorage.setItem(LOCAL_STORAGE_BIN_KEY, currentBinId);
  displayStatus(
    "New jsonbin created successfully. Save its ID for future use.",
    "success"
  );
  return currentBinId;
}

async function loadSubscriptions() {
  const binId = await ensureBinExists();
  if (!binId) return;

  displayStatus("Loading subscriptions...", "info");
  try {
    const response = await fetch(`${JSONBIN_BASE_URL}/b/${binId}/latest`, {
      method: "GET",
      headers: buildHeaders(),
    });

    if (response.status === 404) {
      subscriptions = [];
      renderSubscriptions();
      displayStatus(
        "No subscriptions found yet. Start by adding a record.",
        "info"
      );
      return;
    }

    if (!response.ok) {
      throw new Error("Failed to load data from jsonbin.");
    }

    const payload = await response.json();
    const record = payload.record;
    subscriptions = Array.isArray(record) ? record : [];
    renderSubscriptions();
    displayStatus("Subscriptions loaded successfully.", "success");
  } catch (error) {
    console.error(error);
    displayStatus(`Error loading data: ${error.message}`, "error");
  }
}

async function persistSubscriptions(successMessage) {
  const binId = await ensureBinExists();
  if (!binId) return;

  toggleFormSavingState(true);
  try {
    const response = await fetch(`${JSONBIN_BASE_URL}/b/${binId}`, {
      method: "PUT",
      headers: buildHeaders(),
      body: JSON.stringify(subscriptions),
    });

    if (!response.ok) {
      throw new Error("Unable to save changes to jsonbin.");
    }

    await response.json();
    renderSubscriptions();
    resetForm();
    displayStatus(successMessage, "success");
  } catch (error) {
    console.error(error);
    displayStatus(error.message, "error");
  } finally {
    toggleFormSavingState(false);
  }
}

function displayStatus(message, type = "info") {
  statusBar.textContent = message;
  statusBar.className = `status-bar status-${type}`;
}

function renderSubscriptions() {
  if (!subscriptions.length) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="6" class="empty-state">No subscriptions yet. Add your first one above.</td>
      </tr>`;
    return;
  }

  tableBody.innerHTML = subscriptions
    .map((item) => {
      return `
      <tr>
        <td>
          <strong>${escapeHtml(item.subscriptionName)}</strong><br>
          <small>${escapeHtml(item.emailUsed || item.mobileUsed || "")}</small>
        </td>
        <td>${formatAmount(item.amountPaid)}</td>
        <td>${item.subscriptionMonthlyStarted || ""}</td>
        <td>${escapeHtml(item.paidBy || "--")}</td>
        <td>${escapeHtml(item.usedBy || "--")}</td>
        <td>
          <div class="table-actions">
            <button class="table-button edit" data-id="${
              item.id
            }" type="button">Edit</button>
            <button class="table-button delete" data-id="${
              item.id
            }" type="button">Delete</button>
          </div>
        </td>
      </tr>`;
    })
    .join("");
}

function escapeHtml(value = "") {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) {
    return;
  }

  const formData = new FormData(form);
  const entry = {
    id: editingId || generateId(),
    subscriptionName: formData.get("subscriptionName").trim(),
    emailUsed: formData.get("emailUsed").trim(),
    mobileUsed: formData.get("mobileUsed").trim(),
    amountPaid: Number(formData.get("amountPaid")),
    subscriptionMonthlyStarted: formData.get("subscriptionMonthlyStarted"),
    paymentDetailsUsed: formData.get("paymentDetailsUsed").trim(),
    paidBy: formData.get("paidBy").trim(),
    usedBy: formData.get("usedBy").trim(),
    why: formData.get("why").trim(),
    notes: formData.get("notes").trim(),
  };

  if (
    !entry.subscriptionName ||
    !entry.subscriptionMonthlyStarted ||
    Number.isNaN(entry.amountPaid)
  ) {
    displayStatus("Please fill the required fields before saving.", "error");
    return;
  }

  if (editingId) {
    subscriptions = subscriptions.map((item) =>
      item.id === editingId ? entry : item
    );
    await persistSubscriptions("Subscription updated.");
  } else {
    subscriptions = [...subscriptions, entry];
    await persistSubscriptions("Subscription saved.");
  }
});

tableBody.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  const { id } = button.dataset;
  if (!id) return;

  if (button.classList.contains("edit")) {
    startEditing(id);
  }

  if (button.classList.contains("delete")) {
    deleteSubscription(id);
  }
});

cancelEditButton.addEventListener("click", resetForm);

function startEditing(id) {
  const record = subscriptions.find((item) => item.id === id);
  if (!record) return;

  editingId = id;
  formTitle.textContent = "Edit Subscription";
  submitButton.textContent = "Update Subscription";
  cancelEditButton.classList.remove("hidden");

  form.subscriptionName.value = record.subscriptionName || "";
  form.emailUsed.value = record.emailUsed || "";
  form.mobileUsed.value = record.mobileUsed || "";
  form.amountPaid.value = record.amountPaid || "";
  form.subscriptionMonthlyStarted.value =
    record.subscriptionMonthlyStarted || "";
  form.paymentDetailsUsed.value = record.paymentDetailsUsed || "";
  form.paidBy.value = record.paidBy || "";
  form.usedBy.value = record.usedBy || "";
  form.why.value = record.why || "";
  form.notes.value = record.notes || "";
}

function resetForm() {
  form.reset();
  editingId = null;
  formTitle.textContent = "Add New Subscription";
  submitButton.textContent = "Save Subscription";
  cancelEditButton.classList.add("hidden");
}

async function deleteSubscription(id) {
  const target = subscriptions.find((item) => item.id === id);
  if (!target) return;

  const confirmed = window.confirm(
    `Delete ${target.subscriptionName}? This cannot be undone.`
  );
  if (!confirmed) return;

  subscriptions = subscriptions.filter((item) => item.id !== id);
  await persistSubscriptions("Subscription deleted.");
}

function toggleFormSavingState(isSaving) {
  submitButton.disabled = isSaving;
  if (isSaving) {
    submitButton.textContent = editingId ? "Updating..." : "Saving...";
    return;
  }
  submitButton.textContent = editingId
    ? "Update Subscription"
    : "Save Subscription";
}

function generateId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function formatAmount(value) {
  const numericValue = Number(value);
  if (Number.isNaN(numericValue)) {
    return "--";
  }

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: DEFAULT_CURRENCY,
    }).format(numericValue);
  } catch (error) {
    return numericValue.toFixed(2);
  }
}
