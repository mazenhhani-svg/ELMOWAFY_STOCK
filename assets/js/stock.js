let lastStockSearchData = null;

function escapeStockHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function populateStockFilters(categories = []) {
  const catSelect = document.getElementById("stockCategoryFilter");
  if (catSelect) {
    const prevCat = catSelect.value || "ALL";
    const uniqueCats = Array.from(new Set((categories || []).map(c => String(c || "").trim()).filter(Boolean)));
    catSelect.innerHTML = `<option value="ALL">كل التصنيفات</option>` + uniqueCats.map(c =>
      `<option value="${escapeStockHtml(c)}">${escapeStockHtml(c)}</option>`
    ).join("");
    if (Array.from(catSelect.options).some(opt => opt.value === prevCat)) {
      catSelect.value = prevCat;
    } else {
      catSelect.value = "ALL";
    }
  }

  const whSelect = document.getElementById("stockWarehouseFilter");
  if (whSelect) {
    const prevWh = whSelect.value || "ALL";
    const userWarehouses = (typeof currentUser !== "undefined" && currentUser && Array.isArray(currentUser.warehouses))
      ? currentUser.warehouses
      : [];
    whSelect.innerHTML = `<option value="ALL">كل مخازني (عرض التوزيع الكامل)</option>` + userWarehouses.map(wh => {
      const code = escapeStockHtml(wh.code || wh);
      const name = escapeStockHtml(wh.name || wh.code || wh);
      return `<option value="${code}">${name} (${code})</option>`;
    }).join("");
    if (Array.from(whSelect.options).some(opt => opt.value === prevWh)) {
      whSelect.value = prevWh;
    } else {
      whSelect.value = "ALL";
    }
  }
}

function resetStockFilters() {
  const qInput = document.getElementById("stockQueryInput");
  const catSelect = document.getElementById("stockCategoryFilter");
  const whSelect = document.getElementById("stockWarehouseFilter");
  if (qInput) qInput.value = "";
  if (catSelect) catSelect.value = "ALL";
  if (whSelect) whSelect.value = "ALL";

  const box = document.getElementById("stockResultBox");
  if (box) {
    box.classList.add("hidden");
    box.innerHTML = "";
  }
  lastStockSearchData = null;
}

function onStockFilterChange() {
  const qInput = document.getElementById("stockQueryInput");
  const catSelect = document.getElementById("stockCategoryFilter");
  const whSelect = document.getElementById("stockWarehouseFilter");

  const hasQuery = Boolean(qInput && qInput.value.trim());
  const hasCat = Boolean(catSelect && catSelect.value && catSelect.value !== "ALL");
  const hasWh = Boolean(whSelect && whSelect.value && whSelect.value !== "ALL");

  if (hasQuery || hasCat || hasWh) {
    searchStock();
  }
}

function normalizeStockEntries(data) {
  if (!data) return [];
  if (Array.isArray(data.items) && data.items.length > 0) {
    return data.items.map(entry => {
      const item = entry.item || entry;
      const balances = Array.isArray(entry.balances) ? entry.balances : [];
      const totalQty = typeof entry.totalQty === "number"
        ? entry.totalQty
        : balances.reduce((sum, b) => sum + (Number(b.availableQty) || 0), 0);
      return { item, balances, totalQty };
    });
  }
  if (data.item) {
    const balances = Array.isArray(data.balances) ? data.balances : [];
    const totalQty = balances.reduce((sum, b) => sum + (Number(b.availableQty) || 0), 0);
    return [{ item: data.item, balances, totalQty }];
  }
  return [];
}

function openStockDistributionModal(index) {
  if (!lastStockSearchData) return;
  const entries = normalizeStockEntries(lastStockSearchData);
  const entry = entries[index];
  if (!entry) return;

  const { item, balances, totalQty } = entry;
  const modal = document.getElementById("stockDistributionModal");
  const titleEl = document.getElementById("stockModalItemName");
  const metaEl = document.getElementById("stockModalItemMeta");
  const summaryEl = document.getElementById("stockModalSummary");
  const gridEl = document.getElementById("stockModalWarehousesGrid");

  if (!modal || !titleEl || !metaEl || !summaryEl || !gridEl) return;

  titleEl.textContent = item.name || item.code || "تفاصيل الصنف";
  metaEl.textContent = [
    item.code ? `الكود: ${item.code}` : "",
    item.category ? `التصنيف: ${item.category}` : "",
    item.unit ? `الوحدة: ${item.unit}` : ""
  ].filter(Boolean).join(" | ");

  summaryEl.innerHTML = `
    <span>إجمالي المتاح في المخازن: ${totalQty} ${escapeStockHtml(item.unit || "")}</span>
    <span class="text-xs bg-white/80 px-3 py-1 rounded-lg border border-blue-200">عدد المخازن: ${balances.length}</span>
  `;

  gridEl.innerHTML = balances.map(b => {
    const qty = Number(b.availableQty) || 0;
    const isUserWh = typeof isWarehouseAssignedToUser === "function"
      ? isWarehouseAssignedToUser(b.warehouseCode)
      : false;
    const canMarkDamaged = isUserWh && qty > 0 && typeof openDamagedModal === "function";
    const payload = escapeStockHtml(JSON.stringify({
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit || "",
      warehouseCode: b.warehouseCode,
      warehouseName: b.warehouseName,
      availableQty: qty
    }));

    return `
      <div class="p-4 rounded-xl border ${qty > 0 ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-slate-50"} flex flex-col justify-between gap-3">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-slate-800 text-sm">${escapeStockHtml(b.warehouseName)}</div>
            <div class="text-xs text-slate-500">${escapeStockHtml(b.warehouseCode)}</div>
          </div>
          <div class="text-lg font-extrabold ${qty > 0 ? "text-emerald-700" : "text-slate-400"}">
            ${qty}
          </div>
        </div>

        ${canMarkDamaged ? `
          <button type="button" onclick='closeStockDistributionModal(); openDamagedModal(JSON.parse(this.dataset.payload))' data-payload="${payload}"
            class="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold transition flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <span>تسجيل تلف من هذا المخزن</span>
          </button>
        ` : ""}
      </div>
    `;
  }).join("");

  modal.classList.remove("hidden");
}

function closeStockDistributionModal() {
  const modal = document.getElementById("stockDistributionModal");
  if (modal) {
    modal.classList.add("hidden");
  }
}

async function searchStock() {
  const qInput = document.getElementById("stockQueryInput");
  const catSelect = document.getElementById("stockCategoryFilter");
  const whSelect = document.getElementById("stockWarehouseFilter");

  const query = qInput ? qInput.value.trim() : "";
  const category = catSelect ? catSelect.value : "ALL";
  const warehouseCode = whSelect ? whSelect.value : "ALL";

  if (!query && (!category || category === "ALL") && (!warehouseCode || warehouseCode === "ALL")) {
    return;
  }

  const box = document.getElementById("stockResultBox");
  box.classList.remove("hidden");
  box.innerHTML = `<div class="text-center py-6 text-slate-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;

  try {
    const userId = (typeof currentUser !== "undefined" && currentUser && currentUser.id)
      ? currentUser.id
      : "";
    const res = await callApi({
      action: "checkStock",
      query,
      category,
      warehouseCode,
      userId
    });

    if (res.status === "success" && res.data && Array.isArray(res.data.categories)) {
      populateStockFilters(res.data.categories);
    }

    if (res.status === "success" && res.data && res.data.found) {
      lastStockSearchData = res.data;
      const entries = normalizeStockEntries(res.data);

      if (!entries.length) {
        box.innerHTML = `<div class="text-rose-600 font-bold text-sm">لا توجد أصناف مطابقة</div>`;
        return;
      }

      box.innerHTML = `
        <div class="flex items-center justify-between gap-2 text-xs text-slate-500 font-bold px-1">
          <span>النتائج المطابقة: ${entries.length}</span>
          <span>انقر على أي كارت لعرض توزيع الكميات على المخازن</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${entries.map((entry, idx) => {
            const { item, totalQty } = entry;
            const positiveStock = Number(totalQty) > 0;
            return `
              <div role="button" tabindex="0" onclick="openStockDistributionModal(${idx})"
                onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openStockDistributionModal(${idx});}"
                class="bg-white p-5 rounded-2xl card-shadow border border-slate-100 hover:border-blue-300 transition cursor-pointer flex flex-col justify-between gap-4">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="text-xs font-bold text-blue-600 mb-1">${escapeStockHtml(item.code || "")}</div>
                    <h3 class="text-base font-extrabold text-slate-900">${escapeStockHtml(item.name || "")}</h3>
                    <p class="text-xs text-slate-500 mt-1">${escapeStockHtml(item.category || "بدون تصنيف")} | ${escapeStockHtml(item.unit || "")}</p>
                  </div>
                  <span class="px-3 py-1.5 rounded-xl text-sm font-extrabold shrink-0 ${positiveStock ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"}">
                    ${totalQty}
                  </span>
                </div>

                <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-blue-700">
                  <span>عرض توزيع المخازن</span>
                  <i class="fa-solid fa-up-right-from-square"></i>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    } else {
      lastStockSearchData = null;
      box.innerHTML = `<div class="text-rose-600 font-bold text-sm">${escapeStockHtml((res && res.message) || "لا توجد نتائج مطابقة")}</div>`;
    }
  } catch (err) {
    lastStockSearchData = null;
    box.innerHTML = `<div class="text-rose-600 text-sm">${escapeStockHtml(err.message || "حدث خطأ أثناء البحث")}</div>`;
  }
}
