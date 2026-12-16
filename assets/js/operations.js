let cachedWarehouseOperations = [];

function populateOperationsWarehouseFilter() {
  const select = document.getElementById("opWarehouseFilter");
  if (!select) return;

  const previousVal = select.value || "ALL";
  const warehouses = (typeof currentUser !== "undefined" && currentUser && Array.isArray(currentUser.warehouses))
    ? currentUser.warehouses
    : [];

  select.innerHTML = `<option value="ALL">كل مخازني</option>` + warehouses.map(w =>
    `<option value="${w.code}">${w.name} (${w.code})</option>`
  ).join("");

  if ([...select.options].some(opt => opt.value === previousVal)) {
    select.value = previousVal;
  }
}

function resetOperationsFilters() {
  const typeEl = document.getElementById("opTypeFilter");
  const whEl = document.getElementById("opWarehouseFilter");
  const fromEl = document.getElementById("opDateFromFilter");
  const toEl = document.getElementById("opDateToFilter");
  const searchEl = document.getElementById("opSearchInput");

  if (typeEl) typeEl.value = "ALL";
  if (whEl) whEl.value = "ALL";
  if (fromEl) fromEl.value = "";
  if (toEl) toEl.value = "";
  if (searchEl) searchEl.value = "";

  renderWarehouseOperations();
}

async function loadWarehouseOperations() {
  if (!currentUser) return;
  populateOperationsWarehouseFilter();

  const container = document.getElementById("operationsList");
  container.innerHTML = `<div class="col-span-full text-center py-10 text-slate-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;

  try {
    const res = await callApi({ action: "getWarehouseOperations", userId: currentUser.id });
    if (res.status === "success") {
      cachedWarehouseOperations = Array.isArray(res.data) ? res.data : [];
      renderWarehouseOperations();
    } else {
      container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${res.message || "تعذر تحميل سجل العمليات"}</div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${err.message}</div>`;
  }
}

function getOperationBadgeStyle(type) {
  switch (type) {
    case "توريد":
      return { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", qty: "text-emerald-700", icon: "fa-arrow-down" };
    case "صرف":
      return { badge: "bg-amber-50 text-amber-800 border-amber-200", qty: "text-amber-700", icon: "fa-arrow-up" };
    case "تحويل":
      return { badge: "bg-indigo-50 text-indigo-700 border-indigo-200", qty: "text-indigo-700", icon: "fa-right-left" };
    case "مرتجع":
      return { badge: "bg-sky-50 text-sky-700 border-sky-200", qty: "text-sky-700", icon: "fa-rotate-left" };
    case "تالف":
      return { badge: "bg-rose-50 text-rose-700 border-rose-200", qty: "text-rose-700", icon: "fa-triangle-exclamation" };
    default:
      return { badge: "bg-slate-100 text-slate-700 border-slate-200", qty: "text-slate-800", icon: "fa-box" };
  }
}

function renderWarehouseOperations() {
  const container = document.getElementById("operationsList");
  const badge = document.getElementById("operationsCountBadge");
  if (!container) return;

  const selectedType = (document.getElementById("opTypeFilter")?.value || "ALL").trim();
  const selectedWh = (document.getElementById("opWarehouseFilter")?.value || "ALL").trim();
  const dateFrom = (document.getElementById("opDateFromFilter")?.value || "").trim();
  const dateTo = (document.getElementById("opDateToFilter")?.value || "").trim();
  const query = (document.getElementById("opSearchInput")?.value || "").trim().toLowerCase();

  const filtered = cachedWarehouseOperations.filter(op => {
    // التحقق من صلاحية المخزن على الواجهة أيضاً
    const whMatchesUser = typeof isWarehouseAssignedToUser === "function"
      ? (isWarehouseAssignedToUser(op.warehouseCode) ||
         isWarehouseAssignedToUser(op.fromWarehouseCode) ||
         isWarehouseAssignedToUser(op.toWarehouseCode))
      : true;
    if (!whMatchesUser) return false;

    if (selectedType !== "ALL" && String(op.type || "").trim() !== selectedType) {
      return false;
    }

    if (selectedWh !== "ALL") {
      const matchesWh =
        String(op.warehouseCode || "").trim() === selectedWh ||
        String(op.fromWarehouseCode || "").trim() === selectedWh ||
        String(op.toWarehouseCode || "").trim() === selectedWh;
      if (!matchesWh) return false;
    }

    if (dateFrom && op.dateISO && op.dateISO < dateFrom) {
      return false;
    }
    if (dateTo && op.dateISO && op.dateISO > dateTo) {
      return false;
    }

    if (query) {
      const haystack = [
        op.itemName,
        op.itemCode,
        op.userName,
        op.userId,
        op.party,
        op.notes,
        op.warehouseName,
        op.warehouseCode,
        op.opCode
      ]
        .map(v => String(v || "").toLowerCase())
        .join(" | ");

      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  if (badge) {
    badge.textContent = `عدد العمليات: ${filtered.length}`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl text-center text-slate-500 border border-slate-100">لا توجد عمليات مطابقة لمعايير التصفية الحالية</div>`;
    return;
  }

  container.innerHTML = filtered.map(op => {
    const style = getOperationBadgeStyle(op.type);
    return `
      <div class="bg-white p-5 rounded-2xl card-shadow border border-slate-100 flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="px-2.5 py-1 rounded-lg border text-xs font-extrabold inline-flex items-center gap-1.5 ${style.badge}">
              <i class="fa-solid ${style.icon}"></i>
              <span>${op.type || "حركة"}</span>
            </span>
            <span class="text-xs text-slate-400 font-semibold">${op.timestamp || op.dateISO || ""}</span>
          </div>

          <div class="flex items-center justify-between gap-2 text-xs font-bold text-slate-600">
            <span>${op.warehouseName || op.warehouseCode} [${op.warehouseCode}]</span>
            ${op.opCode ? `<span class="text-slate-400 font-semibold">#${op.opCode}</span>` : ""}
          </div>

          <h3 class="font-extrabold text-slate-900 text-base">${op.itemName || op.itemCode}</h3>

          <div class="text-xs text-slate-600 space-y-1">
            <div>كود الصنف: <strong class="text-slate-800">${op.itemCode}</strong></div>
            <div>الكمية: <strong class="text-sm font-extrabold ${style.qty}">${op.qty}</strong></div>
            ${(op.userName || op.userId) ? `<div>القائم بالعملية: <strong class="text-slate-800">${op.userName || op.userId}</strong></div>` : ""}
          </div>
        </div>

        ${op.party ? `
          <div class="bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs text-slate-700">
            <span class="font-extrabold text-slate-800 block mb-0.5">الجهة / التفاصيل:</span>
            <span>${op.party}</span>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}