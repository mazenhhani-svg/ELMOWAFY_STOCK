let activeDamagedTarget = null;
let cachedDamagedRecords = [];

function isWarehouseAssignedToUser(warehouseCode) {
  const cleanWh = String(warehouseCode || "").trim();
  if (!cleanWh || typeof currentUser === "undefined" || !currentUser) return false;
  const warehouses = Array.isArray(currentUser.warehouses) ? currentUser.warehouses : [];
  return warehouses.some(w => String(w.code || "").trim() === cleanWh);
}

function openDamagedModal(target) {
  if (!currentUser || !target) return;

  if (!isWarehouseAssignedToUser(target.warehouseCode)) {
    Swal.fire("غير مسموح", "هذا المخزن غير مسند إلى حسابك، لا يمكنك تسجيل توالف منه", "error");
    return;
  }

  activeDamagedTarget = target;

  document.getElementById("damagedTargetInfo").innerHTML = `
    <div class="space-y-1">
      <div>الصنف: <strong>${target.itemName}</strong> (${target.itemCode})</div>
      <div>المخزن: <strong>${target.warehouseName}</strong> (${target.warehouseCode})</div>
      <div>الرصيد المتاح حالياً: <strong class="text-rose-700">${target.availableQty}</strong> ${target.unit || ""}</div>
    </div>
  `;

  const qtyInput = document.getElementById("damagedQtyInput");
  qtyInput.value = "";
  qtyInput.max = target.availableQty;
  document.getElementById("damagedAvailableHint").textContent =
    `الحد الأقصى المتاح للخصم من هذا المخزن: ${target.availableQty}`;

  document.getElementById("damagedReasonInput").value = "";
  document.getElementById("damagedModal").classList.remove("hidden");

  setTimeout(() => qtyInput.focus(), 100);
}

function closeDamagedModal() {
  activeDamagedTarget = null;
  document.getElementById("damagedModal").classList.add("hidden");
  document.getElementById("damagedForm").reset();
}

document.getElementById("damagedForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !activeDamagedTarget) return;

  if (!isWarehouseAssignedToUser(activeDamagedTarget.warehouseCode)) {
    Swal.fire("غير مسموح", "غير مسموح لك بتسجيل توالف على مخزن غير مسند إليك", "error");
    closeDamagedModal();
    return;
  }

  const qty = Number(document.getElementById("damagedQtyInput").value);
  const reason = document.getElementById("damagedReasonInput").value.trim();
  const availableQty = Number(activeDamagedTarget.availableQty) || 0;

  if (!qty || isNaN(qty) || qty <= 0) {
    Swal.fire("تنبيه", "يرجى إدخال كمية تالفة صحيحة أكبر من الصفر", "warning");
    return;
  }

  if (qty > availableQty) {
    Swal.fire(
      "تنبيه",
      `الكمية التالفة (${qty}) أكبر من الرصيد المتاح في المخزن (${availableQty})`,
      "warning"
    );
    return;
  }

  if (!reason) {
    Swal.fire("تنبيه", "سبب التلف إلزامي ولا يمكن تركه فارغاً", "warning");
    document.getElementById("damagedReasonInput").focus();
    return;
  }

  const btn = document.getElementById("damagedSubmitBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

  try {
    const res = await callApi({
      action: "recordDamagedItem",
      userId: currentUser.id,
      warehouseCode: activeDamagedTarget.warehouseCode,
      itemCode: activeDamagedTarget.itemCode,
      qty: qty,
      reason: reason
    });

    if (res.status === "success") {
      Swal.fire("تم التسجيل", res.message || "تم خصم الكمية التالفة وتسجيلها في التوالف", "success");
      closeDamagedModal();

      if (document.getElementById("stockQueryInput").value.trim()) {
        searchStock();
      }
      loadDamagedItems();
    } else {
      Swal.fire("تنبيه", res.message || "تعذر تسجيل التلف", "error");
    }
  } catch (err) {
    Swal.fire("خطأ", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-trash-can-arrow-up"></i><span>تأكيد تسجيل التلف</span>`;
  }
});

function populateDamagedWarehouseFilter() {
  const select = document.getElementById("damagedWarehouseFilter");
  if (!select) return;

  const previousVal = select.value || "ALL";
  const warehouses = (typeof currentUser !== "undefined" && currentUser && currentUser.warehouses)
    ? currentUser.warehouses
    : [];

  select.innerHTML = `<option value="ALL">كل مخازني</option>` + warehouses.map(w =>
    `<option value="${w.code}">${w.name} (${w.code})</option>`
  ).join("");

  if ([...select.options].some(opt => opt.value === previousVal)) {
    select.value = previousVal;
  }
}

async function loadDamagedItems() {
  if (!currentUser) return;
  populateDamagedWarehouseFilter();

  const container = document.getElementById("damagedList");
  container.innerHTML = `<div class="col-span-full text-center py-10 text-slate-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;

  try {
    const res = await callApi({ action: "getDamagedItems", userId: currentUser.id });
    if (res.status === "success") {
      cachedDamagedRecords = Array.isArray(res.data) ? res.data : [];
      renderDamagedItems();
    } else {
      container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${res.message || "تعذر تحميل سجل التوالف"}</div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${err.message}</div>`;
  }
}

function renderDamagedItems() {
  const container = document.getElementById("damagedList");
  const filterSelect = document.getElementById("damagedWarehouseFilter");
  const selectedWh = filterSelect ? filterSelect.value : "ALL";

  const filtered = cachedDamagedRecords.filter(rec => {
    if (!isWarehouseAssignedToUser(rec.warehouseCode)) return false;
    if (!selectedWh || selectedWh === "ALL") return true;
    return String(rec.warehouseCode || "").trim() === String(selectedWh).trim();
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl text-center text-slate-500 border border-slate-100">لا توجد أصناف تالفة مسجلة ضمن هذا المخزن</div>`;
    return;
  }

  container.innerHTML = filtered.map(rec => `
    <div class="bg-white p-5 rounded-2xl card-shadow border border-rose-100 flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-extrabold">#${rec.opCode || "تالف"}</span>
          <span class="text-xs text-slate-400 font-semibold">${rec.timestamp || ""}</span>
        </div>

        <div class="text-xs font-bold text-slate-600">${rec.warehouseName || rec.warehouseCode} [${rec.warehouseCode}]</div>
        <h3 class="font-extrabold text-slate-900 text-base">${rec.itemName || rec.itemCode}</h3>

        <div class="text-xs text-slate-600 space-y-1">
          <div>كود الصنف: <strong class="text-slate-800">${rec.itemCode}</strong></div>
          <div>الكمية التالفة: <strong class="text-rose-700 text-sm">${rec.qty}</strong></div>
          ${rec.userId ? `<div>القائم بالحركة: <strong class="text-slate-700">${rec.userId}</strong></div>` : ""}
        </div>
      </div>

      <div class="bg-rose-50/70 border border-rose-100 rounded-xl p-3 text-xs text-rose-900">
        <span class="font-extrabold block mb-0.5">سبب التلف:</span>
        <span>${rec.reason || "-"}</span>
      </div>
    </div>
  `).join("");
}