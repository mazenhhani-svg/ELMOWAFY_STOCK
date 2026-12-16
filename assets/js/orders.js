let activeOrderItem = null;
let salesDraftLines = [];
let salesEditingPermitCode = null;
let salesPermitsCache = [];
let salesWarehousesCache = [];
let pendingSalesResolvedItem = null;
let pendingOrdersCache = [];
let orderBellOpen = false;

const KNOWN_ENTITY_NAMES = {
  INV009: "عميل نقدي"
};

function escapeHtmlSales(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getMovementNotificationBadgeClass(movementType) {
  const t = String(movementType || "").trim();
  if (t.includes("تحويل")) {
    return "bg-purple-100 text-purple-700";
  }
  if (t.includes("مرتجع")) {
    return "bg-sky-100 text-sky-800";
  }
  return "bg-amber-100 text-amber-800";
}

function buildWarehouseNameLookup() {
  const map = new Map(Object.entries(KNOWN_ENTITY_NAMES));
  const sources = [
    ...(Array.isArray(currentUser?.warehouses) ? currentUser.warehouses : []),
    ...(Array.isArray(window.stockWarehouses) ? window.stockWarehouses : []),
    ...(Array.isArray(salesWarehousesCache) ? salesWarehousesCache : [])
  ];

  sources.forEach(w => {
    const code = String(w?.code || w?.warehouseCode || "").trim();
    const name = String(w?.name || w?.warehouseName || "").trim();
    if (code && name && name !== code) {
      map.set(code, name);
    }
  });

  return map;
}

function resolveWarehouseDisplayName(codeOrText, fallbackName = "") {
  const raw = String(codeOrText ?? "").trim();
  if (!raw) return "";

  const cleanFallback = String(fallbackName ?? "").trim();
  if (cleanFallback && cleanFallback !== raw) {
    return cleanFallback;
  }

  const lookup = buildWarehouseNameLookup();
  const matchedName = lookup.get(raw);
  if (matchedName) {
    return matchedName;
  }

  return raw;
}

if (!document.getElementById("ordersActionLockStyle")) {
  const style = document.createElement("style");
  style.id = "ordersActionLockStyle";
  style.textContent = `
    @keyframes ordersSpin {
      to { transform: rotate(360deg); }
    }
    .orders-btn-spinner {
      display: inline-block;
      width: 14px;
      height: 14px;
      border: 2px solid currentColor;
      border-top-color: transparent;
      border-radius: 50%;
      animation: ordersSpin 0.7s linear infinite;
      vertical-align: middle;
      margin-left: 6px;
    }
    .orders-btn-locked {
      opacity: 0.75;
      cursor: not-allowed !important;
      pointer-events: none;
    }
    #orderBellDropdown {
      position: fixed;
      bottom: 20px;
      left: 80px;
      right: auto;
      top: auto;
      width: 360px;
      max-width: calc(100vw - 96px);
      max-height: min(65vh, 420px);
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      z-index: 999;
    }
    @media (max-width: 640px) {
      #orderBellDropdown {
        bottom: 16px;
        left: 72px;
        right: 12px;
        width: auto;
        max-width: calc(100vw - 84px);
        max-height: 60vh;
      }
    }
  `;
  document.head.appendChild(style);
}

async function runProtectedAction(btnOrSelector, asyncAction, options = {}) {
  const btn = typeof btnOrSelector === "string"
    ? document.querySelector(btnOrSelector)
    : btnOrSelector;

  if (!btn) {
    return await asyncAction();
  }

  if (btn.dataset.ordersLocked === "true" || btn.disabled) {
    return;
  }

  btn.dataset.ordersLocked = "true";
  const prevDisabled = btn.disabled;
  const prevHtml = btn.innerHTML;
  const loadingText = options.loadingText || "جاري التنفيذ...";
  const lockMs = options.lockMs || 25000;

  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  btn.classList.add("orders-btn-locked");
  btn.innerHTML = `<span class="orders-btn-spinner"></span><span>${escapeHtmlSales(loadingText)}</span>`;

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    clearTimeout(timerId);
    btn.dataset.ordersLocked = "false";
    btn.disabled = prevDisabled;
    btn.removeAttribute("aria-busy");
    btn.classList.remove("orders-btn-locked");
    btn.innerHTML = prevHtml;
  };

  const timerId = setTimeout(release, lockMs);

  try {
    return await asyncAction();
  } finally {
    release();
  }
}

function findTopBarContainer() {
  const logoutBtn = Array.from(document.querySelectorAll("button, a")).find(el =>
    String(el.textContent || "").includes("خروج")
  );
  if (logoutBtn && logoutBtn.parentElement) {
    return logoutBtn.parentElement;
  }
  return document.querySelector("header, nav, .top-bar, .navbar") || null;
}

function ensureOrderBellInTopBar(shouldRenderList = true) {
  if (!currentUser || (typeof isSalesSession === "function" && isSalesSession())) return null;

  let bellWrapper = document.getElementById("orderNotificationsBellWrapper");
  if (!bellWrapper) {
    const container = findTopBarContainer();
    if (!container) return null;

    bellWrapper = document.createElement("div");
    bellWrapper.id = "orderNotificationsBellWrapper";
    bellWrapper.className = "relative inline-flex items-center";
    bellWrapper.innerHTML = `
      <button type="button" id="orderBellBtn" onclick="toggleOrderNotificationsDropdown(event)"
        title="إشعارات الأوردرات"
        class="relative inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm transition">
        <i class="fa-regular fa-bell text-base"></i>
        <span id="orderBellBadge"
          class="hidden absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold flex items-center justify-center">
          0
        </span>
      </button>
    `;

    const logoutBtn = Array.from(container.querySelectorAll("button, a")).find(el =>
      String(el.textContent || "").includes("خروج")
    );
    if (logoutBtn) {
      container.insertBefore(bellWrapper, logoutBtn);
    } else {
      container.appendChild(bellWrapper);
    }
  }

  let dd = document.getElementById("orderBellDropdown");
  if (!dd) {
    dd = document.createElement("div");
    dd.id = "orderBellDropdown";
    dd.className = "hidden bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 text-right";
    dd.innerHTML = `
      <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 sticky top-0 bg-white z-10">
        <span class="text-xs font-extrabold text-slate-800">إشعارات الأوردرات المعلقة</span>
        <span class="text-[11px] text-slate-400">تُزال عند التأكيد أو الرفض</span>
      </div>
      <div id="orderBellList" class="space-y-2">
        <div class="text-xs text-slate-400 text-center py-4">لا توجد أوردرات مطلوبة</div>
      </div>
    `;
    document.body.appendChild(dd);
  } else if (dd.parentElement !== document.body) {
    document.body.appendChild(dd);
  }

  if (!window.__orderBellOutsideClickBound) {
    window.__orderBellOutsideClickBound = true;
    document.addEventListener("click", (e) => {
      const wrap = document.getElementById("orderNotificationsBellWrapper");
      const panel = document.getElementById("orderBellDropdown");
      const fabMenu = document.getElementById("fabQuickContainer");
      const clickedInsideWrap = wrap && wrap.contains(e.target);
      const clickedInsidePanel = panel && panel.contains(e.target);
      const clickedInsideFab = fabMenu && fabMenu.contains(e.target);
      if (!clickedInsideWrap && !clickedInsidePanel && !clickedInsideFab) {
        orderBellOpen = false;
        if (panel) panel.classList.add("hidden");
      }
    });
  }

  if (shouldRenderList) {
    renderOrderNotificationsBell(false);
  }
  return bellWrapper;
}

function toggleOrderNotificationsDropdown(event) {
  if (event) event.stopPropagation();
  ensureOrderBellInTopBar(false);
  const dd = document.getElementById("orderBellDropdown");
  if (!dd) return;

  orderBellOpen = !orderBellOpen;
  dd.classList.toggle("hidden", !orderBellOpen);
  if (orderBellOpen) {
    renderOrderNotificationsBell(false);
  }
}

function openOrderFromNotification(rowIndex) {
  const item = pendingOrdersCache.find(o => Number(o.rowIndex) === Number(rowIndex));
  if (!item) return;

  orderBellOpen = false;
  const dd = document.getElementById("orderBellDropdown");
  if (dd) dd.classList.add("hidden");

  const ordersTab = document.getElementById("ordersTab");
  if (ordersTab && ordersTab.classList.contains("hidden")) {
    const ordersNavBtn = Array.from(document.querySelectorAll("button, a")).find(el =>
      String(el.textContent || "").includes("الأوردرات الخاصة بمخزني")
    );
    if (ordersNavBtn) ordersNavBtn.click();
  }

  openScanModal(item);
}

function renderOrderNotificationsBell(shouldEnsure = true) {
  if (shouldEnsure) {
    ensureOrderBellInTopBar(false);
  }
  const badge = document.getElementById("orderBellBadge");
  const listEl = document.getElementById("orderBellList");
  if (!badge || !listEl) return;

  const count = Array.isArray(pendingOrdersCache) ? pendingOrdersCache.length : 0;

  if (count > 0) {
    badge.textContent = String(count);
    badge.classList.remove("hidden");
  } else {
    badge.textContent = "0";
    badge.classList.add("hidden");
  }

  if (count === 0) {
    listEl.innerHTML = `<div class="text-xs text-slate-400 text-center py-4">لا توجد أوردرات مطلوبة</div>`;
    return;
  }

  listEl.innerHTML = pendingOrdersCache
    .map(item => {
      const badgeClass = getMovementNotificationBadgeClass(item.movementType);
      const whDisplay = resolveWarehouseDisplayName(item.warehouseCode, item.warehouseName);
      return `
        <button type="button" onclick="openOrderFromNotification(${Number(item.rowIndex)})"
          class="w-full text-right p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-100 hover:border-blue-200 transition block">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-extrabold text-blue-700">#${escapeHtmlSales(item.orderId)}</span>
            <span class="px-2 py-0.5 rounded ${badgeClass} text-[11px] font-bold">${escapeHtmlSales(item.movementType)}</span>
          </div>
          <div class="text-xs font-bold text-slate-800 mt-1 truncate">${escapeHtmlSales(item.itemName)}</div>
          <div class="flex items-center justify-between text-[11px] text-slate-500 mt-1">
            <span class="truncate">مخزن: <strong>${escapeHtmlSales(whDisplay)}</strong></span>
            <span>الكمية: <strong class="text-emerald-700">${escapeHtmlSales(item.requestedQty)}</strong></span>
          </div>
        </button>
      `;
    })
    .join("");
}

function isSalesSession() {
  if (typeof isSalesUser === "function") {
    return isSalesUser(currentUser);
  }
  if (!currentUser) return false;
  const t = String(currentUser.title || currentUser.role || "").trim();
  return t.includes("سيلز") || t.toLowerCase().includes("sales");
}

function getUserOwnWarehouse() {
  const list = Array.isArray(currentUser?.warehouses) ? currentUser.warehouses : [];
  if (list.length === 0) {
    return { code: "", name: "" };
  }
  const first = list[0];
  return {
    code: String(first.code || first.warehouseCode || "").trim(),
    name: String(first.name || first.warehouseName || first.code || "").trim()
  };
}

function getAvailableWarehousesForSales() {
  if (Array.isArray(salesWarehousesCache) && salesWarehousesCache.length > 0) {
    return salesWarehousesCache;
  }
  const fromUser = Array.isArray(currentUser?.warehouses) ? currentUser.warehouses : [];
  const fromStock = Array.isArray(window.stockWarehouses) ? window.stockWarehouses : [];
  const merged = [...fromUser, ...fromStock];
  const map = new Map();

  merged.forEach(w => {
    const code = String(w.code || w.warehouseCode || "").trim();
    if (!code) return;
    const name = String(w.name || w.warehouseName || code).trim();
    if (!map.has(code)) {
      map.set(code, { code, name });
    }
  });

  salesWarehousesCache = Array.from(map.values());
  return salesWarehousesCache;
}

async function ensureSalesWarehousesLoaded() {
  let list = getAvailableWarehousesForSales();
  if (list.length > 0) return list;

  if (typeof callApi === "function") {
    try {
      const res = await callApi({ action: "getStockFiltersData" });
      const whs = res?.data?.warehouses || [];
      if (Array.isArray(whs) && whs.length > 0) {
        salesWarehousesCache = whs
          .map(w => ({
            code: String(w.code || w.warehouseCode || "").trim(),
            name: String(w.name || w.warehouseName || w.code || "").trim()
          }))
          .filter(w => w.code);
        list = salesWarehousesCache;
      }
    } catch (_) {}
  }
  return list;
}

function getSalesStatusBadge(status) {
  const s = String(status || "").trim();
  if (s === "مسودة") {
    return `<span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-extrabold">مسودة</span>`;
  }
  if (s === "قيد المراجعة") {
    return `<span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-extrabold">قيد المراجعة</span>`;
  }
  if (s === "تم التأكيد" || s === "مقبول") {
    return `<span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold">${escapeHtmlSales(s)}</span>`;
  }
  if (s === "مرفوض") {
    return `<span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold">مرفوض</span>`;
  }
  if (s === "ملغي") {
    return `<span class="px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-600 border border-zinc-200 text-xs font-extrabold">ملغي</span>`;
  }
  return `<span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-extrabold">${escapeHtmlSales(s || "قيد المراجعة")}</span>`;
}

function getSalesAutoCounterpartyText() {
  const typeVal = document.getElementById("salesPermitType")?.value || "صرف";
  const ownWh = getUserOwnWarehouse();

  if (typeVal === "صرف") {
    return resolveWarehouseDisplayName("INV009");
  }
  if (ownWh.code) {
    return resolveWarehouseDisplayName(ownWh.code, ownWh.name);
  }
  return "غير محدد";
}

function getAvailableQtyForItemInWarehouse(itemObj, warehouseCode) {
  const balances = Array.isArray(itemObj?.balances) ? itemObj.balances : [];
  const whCode = String(warehouseCode || "").trim();
  if (!whCode || balances.length === 0) return null;

  const matched = balances.find(
    b => String(b.warehouseCode || b.code || "").trim() === whCode
  );
  if (!matched) return 0;
  const qty = Number(matched.availableQty ?? matched.qty ?? matched.balance ?? 0);
  return isNaN(qty) ? 0 : qty;
}

function syncSalesTargetPlaceholder() {
  const typeVal = document.getElementById("salesPermitType")?.value || "صرف";
  const label = document.getElementById("salesTargetLabel");
  const counterLabel = document.getElementById("salesCounterpartyLabel");
  const counterInput = document.getElementById("salesUserWarehouseDisplay");

  if (label) {
    if (typeVal === "تحويل داخلي") {
      label.textContent = "المخزن المحول إليه (المراد تنفيذ العملية عليه)";
    } else if (typeVal === "مرتجع") {
      label.textContent = "المخزن المراد الإرجاع إليه (جميع المخازن)";
    } else {
      label.textContent = "المخزن المراد الصرف منه (حسب الرصيد)";
    }
  }

  if (counterLabel) {
    counterLabel.textContent = typeVal === "صرف"
      ? "الجهة (تلقائي لأذن الصرف)"
      : "مخزن المستخدم الحالي (تلقائي)";
  }

  if (counterInput) {
    counterInput.value = getSalesAutoCounterpartyText();
  }

  updateSalesWarehouseOptionsForItem();
}

function updateSalesWarehouseOptionsForItem() {
  const select = document.getElementById("salesLineWarehouse");
  if (!select) return;

  const typeVal = document.getElementById("salesPermitType")?.value || "صرف";
  const ownWh = getUserOwnWarehouse();
  const allWarehouses = getAvailableWarehousesForSales();
  const balances = Array.isArray(pendingSalesResolvedItem?.balances)
    ? pendingSalesResolvedItem.balances
    : [];

  if (!pendingSalesResolvedItem) {
    select.innerHTML = `<option value="">اختر الصنف أولاً لعرض المخازن المتاحة</option>`;
    return;
  }

  const balanceMap = new Map();
  balances.forEach(b => {
    const code = String(b.warehouseCode || b.code || "").trim();
    if (!code) return;
    const qty = Number(b.availableQty ?? b.qty ?? b.balance ?? 0);
    balanceMap.set(code, {
      code,
      name: String(b.warehouseName || b.name || "").trim(),
      qty: isNaN(qty) ? 0 : qty
    });
  });

  const mergedCodes = new Set([
    ...allWarehouses.map(w => w.code),
    ...Array.from(balanceMap.keys())
  ]);

  const options = [];
  mergedCodes.forEach(code => {
    const whObj = allWarehouses.find(w => w.code === code);
    const balObj = balanceMap.get(code);
    const name = (balObj && balObj.name) || (whObj && whObj.name) || resolveWarehouseDisplayName(code);
    const availQty = balObj ? balObj.qty : 0;
    const hasStock = availQty > 0;
    const qtyLabel = balObj ? ` — متاح: ${availQty}` : "";

    if (typeVal === "مرتجع") {
      const isOtherWh = ownWh.code ? code !== ownWh.code : true;
      options.push({
        code,
        name,
        availQty,
        hasStock,
        isOtherWh,
        label: `${name}${qtyLabel}`
      });
    } else if (hasStock || balances.length === 0) {
      options.push({
        code,
        name,
        availQty,
        hasStock,
        isOtherWh: false,
        label: `${name}${qtyLabel}`
      });
    }
  });

  options.sort((a, b) => {
    if (typeVal === "مرتجع") {
      if (a.isOtherWh && !b.isOtherWh) return -1;
      if (!a.isOtherWh && b.isOtherWh) return 1;
    }
    return Number(b.hasStock) - Number(a.hasStock);
  });

  if (options.length === 0) {
    select.innerHTML = `<option value="">لا يوجد رصيد متاح لهذا الصنف في المخازن</option>`;
    updateSalesItemPreviewText();
    return;
  }

  const prevSelected = select.value;
  select.innerHTML = options
    .map(opt => `<option value="${escapeHtmlSales(opt.code)}">${escapeHtmlSales(opt.label)}</option>`)
    .join("");

  if (typeVal === "مرتجع" && options.some(o => o.isOtherWh)) {
    const firstOther = options.find(o => o.isOtherWh);
    select.value = firstOther.code;
  } else if (prevSelected && options.some(o => o.code === prevSelected)) {
    select.value = prevSelected;
  } else {
    select.value = options[0].code;
  }

  updateSalesItemPreviewText();
}

function updateSalesItemPreviewText() {
  const preview = document.getElementById("salesSelectedItemPreview");
  if (!preview || !pendingSalesResolvedItem) return;

  const typeVal = document.getElementById("salesPermitType")?.value || "صرف";
  const ownWh = getUserOwnWarehouse();
  const selectedWh = document.getElementById("salesLineWarehouse")?.value || "";

  const checkWhCode = typeVal === "مرتجع" ? (ownWh.code || selectedWh) : selectedWh;
  const checkAvail = getAvailableQtyForItemInWarehouse(pendingSalesResolvedItem, checkWhCode);

  preview.innerHTML = `
    <div>
      <strong class="text-sm">${escapeHtmlSales(pendingSalesResolvedItem.name)}</strong>
      <span class="mx-2 text-blue-700 font-extrabold">[${escapeHtmlSales(pendingSalesResolvedItem.code)}]</span>
      ${
        checkWhCode && checkAvail !== null
          ? `<span class="${checkAvail > 0 ? "text-emerald-700" : "text-rose-700"} font-bold">المتاح في ${escapeHtmlSales(resolveWarehouseDisplayName(checkWhCode))}: ${checkAvail}</span>`
          : ""
      }
      ${
        typeVal === "مرتجع" && selectedWh
          ? `<span class="mx-2 text-indigo-700 font-bold">← إرجاع إلى: ${escapeHtmlSales(resolveWarehouseDisplayName(selectedWh))}</span>`
          : ""
      }
    </div>
    <button type="button" onclick="clearPendingSalesItem()" class="text-xs text-slate-600 underline">تغيير الصنف</button>
  `;
}

function ensureSalesWorkspaceUI() {
  if (!currentUser || !isSalesSession()) return null;

  const ordersTab = document.getElementById("ordersTab");
  if (!ordersTab) return null;

  let wrapper = document.getElementById("salesPermitsWorkspace");
  if (wrapper) return wrapper;

  wrapper = document.createElement("div");
  wrapper.id = "salesPermitsWorkspace";
  wrapper.className = "space-y-6";
  wrapper.innerHTML = `
    <div class="bg-white p-5 rounded-2xl card-shadow border border-slate-100">
      <div class="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 class="text-lg font-extrabold text-slate-900">إدارة أذونات المخازن (سيلز)</h2>
          <p class="text-xs text-slate-500 mt-0.5">اختر الصنف أولاً ثم حدد المخزن وأضف البنود لإنشاء الإذن</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" id="salesSubTabCreateBtn" onclick="switchSalesSubTab('create')"
            class="px-4 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white transition">
            إنشاء إذن جديد
          </button>
          <button type="button" id="salesSubTabHistoryBtn" onclick="switchSalesSubTab('history')"
            class="px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 text-slate-700 hover:bg-slate-200 transition">
            سجل الأذونات وحالتها
          </button>
        </div>
      </div>

      <div id="salesCreatePanel" class="pt-5 space-y-5">
        <div id="salesEditingBanner" class="hidden p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-between">
          <span id="salesEditingBannerText"></span>
          <button type="button" onclick="resetSalesPermitForm()" class="underline text-amber-800">إلغاء التعديل</button>
        </div>

        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div class="md:col-span-6">
              <label class="block text-xs font-extrabold text-slate-700 mb-1.5">1. اختر الصنف (بالاسم أو الكود أو الباركود)</label>
              <div class="flex gap-2">
                <input id="salesItemSearchInput" type="text" placeholder="اكتب اسم الصنف أو الكود أو امسح الباركود..."
                  onkeydown="if(event.key==='Enter'){event.preventDefault();searchSalesItemForLine();}"
                  class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <button type="button" id="salesSearchItemBtn" onclick="searchSalesItemForLine()"
                  class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition">
                  <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button type="button" id="salesScanBarcodeBtn" onclick="scanBarcodeForSalesLine()" title="مسح باركود"
                  class="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition">
                  <i class="fa-solid fa-barcode"></i>
                </button>
              </div>
            </div>

            <div class="md:col-span-3">
              <label class="block text-xs font-extrabold text-slate-700 mb-1.5">الكمية</label>
              <input id="salesLineQty" type="number" min="0.01" step="any" placeholder="0"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>

            <div class="md:col-span-3">
              <button type="button" id="salesAddLineBtn" onclick="addSalesPermitLine()"
                class="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5">
                <i class="fa-solid fa-plus"></i>
                <span>إضافة بند للإذن</span>
              </button>
            </div>
          </div>

          <div id="salesSelectedItemPreview" class="hidden p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2"></div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1.5">نوع الإذن</label>
            <select id="salesPermitType" onchange="syncSalesTargetPlaceholder()"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="صرف">أذن صرف</option>
              <option value="تحويل داخلي">إذن تحويل داخلي</option>
              <option value="مرتجع">إذن مرتجع</option>
            </select>
          </div>

          <div>
            <label id="salesTargetLabel" class="block text-xs font-extrabold text-slate-700 mb-1.5">2. المخزن المراد الصرف منه (حسب الرصيد)</label>
            <select id="salesLineWarehouse" onchange="updateSalesItemPreviewText()"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">اختر الصنف أولاً لعرض المخازن المتاحة</option>
            </select>
          </div>

          <div>
            <label id="salesCounterpartyLabel" class="block text-xs font-extrabold text-slate-700 mb-1.5">الجهة (تلقائي لأذن الصرف)</label>
            <input id="salesUserWarehouseDisplay" type="text" readonly value="عميل نقدي"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-sm font-bold text-slate-700 cursor-not-allowed" />
          </div>
        </div>

        <div class="overflow-x-auto border border-slate-200 rounded-2xl">
          <table class="w-full text-right text-xs">
            <thead class="bg-slate-100 text-slate-700 font-extrabold">
              <tr>
                <th class="py-3 px-3">#</th>
                <th class="py-3 px-3">المخزن المحدد</th>
                <th class="py-3 px-3">كود الصنف</th>
                <th class="py-3 px-3">اسم الصنف</th>
                <th class="py-3 px-3">الكمية</th>
                <th class="py-3 px-3">إجراء</th>
              </tr>
            </thead>
            <tbody id="salesPermitLinesBody" class="divide-y divide-slate-100 bg-white">
              <tr>
                <td colspan="6" class="py-6 text-center text-slate-400">لم يتم إضافة أصناف بعد</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button type="button" id="salesSaveDraftBtn" onclick="submitSalesPermitForm(true, this)"
            class="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-extrabold transition flex items-center gap-1.5">
            <i class="fa-regular fa-floppy-disk"></i>
            <span>حفظ كمسودة</span>
          </button>
          <button type="button" id="salesSubmitPermitBtn" onclick="submitSalesPermitForm(false, this)"
            class="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition flex items-center gap-1.5">
            <i class="fa-solid fa-paper-plane"></i>
            <span>إرسال الإذن للمخازن</span>
          </button>
        </div>
      </div>

      <div id="salesHistoryPanel" class="hidden pt-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5" id="salesStatusFilterGroup">
            <button type="button" data-status="الكل" onclick="filterSalesPermits('الكل')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white">الكل</button>
            <button type="button" data-status="مسودة" onclick="filterSalesPermits('مسودة')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">مسودة</button>
            <button type="button" data-status="قيد المراجعة" onclick="filterSalesPermits('قيد المراجعة')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">قيد المراجعة</button>
            <button type="button" data-status="مقبول" onclick="filterSalesPermits('مقبول')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">مقبول / مؤكد</button>
            <button type="button" data-status="مرفوض" onclick="filterSalesPermits('مرفوض')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">مرفوض</button>
            <button type="button" data-status="ملغي" onclick="filterSalesPermits('ملغي')" class="sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">ملغي</button>
          </div>
          <button type="button" id="salesRefreshHistoryBtn" onclick="loadSalesPermitsHistory(this)"
            class="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
            <i class="fa-solid fa-rotate-right"></i> تحديث
          </button>
        </div>
        <div id="salesPermitsHistoryList" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
      </div>
    </div>
  `;

  Array.from(ordersTab.children).forEach(child => {
    if (child.id !== "salesPermitsWorkspace") {
      child.classList.add("hidden");
    }
  });

  ordersTab.appendChild(wrapper);
  syncSalesTargetPlaceholder();
  renderSalesDraftLines();
  return wrapper;
}

function populateSalesWarehouseSelect() {
  syncSalesTargetPlaceholder();
}

function switchSalesSubTab(subTab) {
  const createPanel = document.getElementById("salesCreatePanel");
  const historyPanel = document.getElementById("salesHistoryPanel");
  const createBtn = document.getElementById("salesSubTabCreateBtn");
  const historyBtn = document.getElementById("salesSubTabHistoryBtn");
  if (!createPanel || !historyPanel || !createBtn || !historyBtn) return;

  const isCreate = subTab === "create";
  createPanel.classList.toggle("hidden", !isCreate);
  historyPanel.classList.toggle("hidden", isCreate);

  createBtn.className = isCreate
    ? "px-4 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white transition"
    : "px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
  historyBtn.className = !isCreate
    ? "px-4 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white transition"
    : "px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";

  if (!isCreate) {
    loadSalesPermitsHistory();
  }
}

async function searchSalesItemForLine(overrideQuery) {
  const searchBtn = document.getElementById("salesSearchItemBtn");
  return await runProtectedAction(searchBtn, async () => {
    const input = document.getElementById("salesItemSearchInput");
    const preview = document.getElementById("salesSelectedItemPreview");
    const query = String(overrideQuery ?? input?.value ?? "").trim();
    if (!query || !preview) return;

    await ensureSalesWarehousesLoaded();

    preview.classList.remove("hidden");
    preview.innerHTML = `<span class="text-slate-600"><i class="fa-solid fa-spinner fa-spin"></i> جاري البحث عن الصنف وأرصدة المخازن...</span>`;

    try {
      const res = await callApi({
        action: "checkStock",
        query,
        userId: currentUser?.id || ""
      });

      const data = res?.data || {};
      const firstMatch =
        data.item ||
        (Array.isArray(data.results) && data.results[0]?.item) ||
        (Array.isArray(data.items) && data.items[0]) ||
        null;

      if (!res.found && !firstMatch) {
        pendingSalesResolvedItem = null;
        updateSalesWarehouseOptionsForItem();
        preview.innerHTML = `<span class="text-rose-700 font-bold">لم يتم العثور على صنف مطابق لـ "${escapeHtmlSales(query)}"</span>`;
        return;
      }

      const code = String(firstMatch?.code || firstMatch?.itemCode || query).trim();
      const name = String(firstMatch?.name || firstMatch?.itemName || code).trim();
      const balances = Array.isArray(data.balances)
        ? data.balances
        : Array.isArray(data.results?.[0]?.balances)
        ? data.results[0].balances
        : [];

      pendingSalesResolvedItem = { code, name, balances };
      if (input) input.value = code;

      updateSalesWarehouseOptionsForItem();
    } catch (err) {
      pendingSalesResolvedItem = null;
      updateSalesWarehouseOptionsForItem();
      preview.innerHTML = `<span class="text-rose-700 font-bold">${escapeHtmlSales(err.message)}</span>`;
    }
  }, { loadingText: "" });
}

function clearPendingSalesItem() {
  pendingSalesResolvedItem = null;
  const preview = document.getElementById("salesSelectedItemPreview");
  if (preview) {
    preview.classList.add("hidden");
    preview.innerHTML = "";
  }
  updateSalesWarehouseOptionsForItem();
}

async function scanBarcodeForSalesLine() {
  const { value: code, isConfirmed } = await Swal.fire({
    title: "إدخال أو مسح الباركود",
    input: "text",
    inputPlaceholder: "امسح الباركود أو أدخل الكود",
    showCancelButton: true,
    confirmButtonText: "بحث",
    cancelButtonText: "إلغاء"
  });

  if (isConfirmed && code && code.trim()) {
    const input = document.getElementById("salesItemSearchInput");
    if (input) input.value = code.trim();
    await searchSalesItemForLine(code.trim());
  }
}

async function addSalesPermitLine() {
  const addBtn = document.getElementById("salesAddLineBtn");
  return await runProtectedAction(addBtn, async () => {
    const whSelect = document.getElementById("salesLineWarehouse");
    const searchInput = document.getElementById("salesItemSearchInput");
    const qtyInput = document.getElementById("salesLineQty");
    const movementType = document.getElementById("salesPermitType")?.value || "صرف";
    const ownWh = getUserOwnWarehouse();

    const rawQuery = String(searchInput?.value || "").trim();
    const qty = Number(qtyInput?.value);

    if (!rawQuery) {
      Swal.fire("تنبيه", "يرجى اختيار أو إدخال الصنف أولاً", "warning");
      return;
    }

    if (!pendingSalesResolvedItem || pendingSalesResolvedItem.code.toLowerCase() !== rawQuery.toLowerCase()) {
      await searchSalesItemForLine(rawQuery);
    }

    const selectedWhCode = String(whSelect?.value || "").trim();
    if (!selectedWhCode) {
      Swal.fire("تنبيه", "لا يوجد مخزن متاح أو محدد لهذا الصنف", "warning");
      return;
    }

    if (!qty || isNaN(qty) || qty <= 0) {
      Swal.fire("تنبيه", "يرجى إدخال كمية صحيحة أكبر من صفر", "warning");
      return;
    }

    if (movementType === "مرتجع") {
      const checkWh = ownWh.code || selectedWhCode;
      const availQty = getAvailableQtyForItemInWarehouse(pendingSalesResolvedItem, checkWh);
      if (availQty === null || availQty <= 0) {
        Swal.fire("تنبيه", `لا يتوفر رصيد للصنف في مخزنك (${resolveWarehouseDisplayName(checkWh)}) لتنفيذ المرتجع`, "error");
        return;
      }
      if (qty > availQty) {
        Swal.fire("تنبيه", `الكمية المطلوبة للمرتجع (${qty}) تتجاوز الرصيد المتاح في مخزنك (${resolveWarehouseDisplayName(checkWh)}) وهو (${availQty})`, "error");
        return;
      }
    }

    const lineWarehouseCode = movementType === "مرتجع" ? (ownWh.code || selectedWhCode) : selectedWhCode;
    const lineTargetCode = movementType === "مرتجع"
      ? selectedWhCode
      : (movementType === "صرف" ? "INV009" : (ownWh.code || ""));

    const itemCode = pendingSalesResolvedItem?.code || rawQuery;
    const itemName = pendingSalesResolvedItem?.name || rawQuery;
    const whList = getAvailableWarehousesForSales();
    const whObj = whList.find(w => w.code === lineWarehouseCode);
    const warehouseName = whObj ? whObj.name : resolveWarehouseDisplayName(lineWarehouseCode);

    salesDraftLines.push({
      warehouseCode: lineWarehouseCode,
      warehouseName,
      targetCode: lineTargetCode,
      itemCode,
      itemName,
      qty
    });

    if (searchInput) searchInput.value = "";
    if (qtyInput) qtyInput.value = "";
    clearPendingSalesItem();
    renderSalesDraftLines();
  }, { loadingText: "جاري الإضافة..." });
}

function removeSalesDraftLine(index) {
  salesDraftLines.splice(index, 1);
  renderSalesDraftLines();
}

function renderSalesDraftLines() {
  const tbody = document.getElementById("salesPermitLinesBody");
  if (!tbody) return;

  if (!Array.isArray(salesDraftLines) || salesDraftLines.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="py-6 text-center text-slate-400">لم يتم إضافة أصناف بعد</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = salesDraftLines
    .map((line, idx) => {
      const whLabel = resolveWarehouseDisplayName(line.warehouseCode, line.warehouseName);
      const destLabel = line.targetCode ? ` ← ${resolveWarehouseDisplayName(line.targetCode)}` : "";
      return `
        <tr class="hover:bg-slate-50">
          <td class="py-2.5 px-3 font-bold text-slate-500">${idx + 1}</td>
          <td class="py-2.5 px-3 font-bold text-slate-800">${escapeHtmlSales(whLabel)}<span class="text-xs text-indigo-700 font-extrabold">${escapeHtmlSales(destLabel)}</span></td>
          <td class="py-2.5 px-3 font-extrabold text-blue-700">${escapeHtmlSales(line.itemCode)}</td>
          <td class="py-2.5 px-3 font-bold text-slate-800">${escapeHtmlSales(line.itemName)}</td>
          <td class="py-2.5 px-3 font-extrabold text-emerald-700">${escapeHtmlSales(line.qty)}</td>
          <td class="py-2.5 px-3">
            <button type="button" onclick="removeSalesDraftLine(${idx})"
              class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold">
              حذف
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function resetSalesPermitForm() {
  salesDraftLines = [];
  salesEditingPermitCode = null;
  clearPendingSalesItem();

  const banner = document.getElementById("salesEditingBanner");
  if (banner) banner.classList.add("hidden");

  const searchInput = document.getElementById("salesItemSearchInput");
  if (searchInput) searchInput.value = "";

  const qtyInput = document.getElementById("salesLineQty");
  if (qtyInput) qtyInput.value = "";

  syncSalesTargetPlaceholder();
  renderSalesDraftLines();
}

async function submitSalesPermitForm(isDraft, triggerBtn) {
  if (!currentUser) return;

  const targetBtn = triggerBtn || (isDraft
    ? document.getElementById("salesSaveDraftBtn")
    : document.getElementById("salesSubmitPermitBtn"));

  return await runProtectedAction(targetBtn, async () => {
    if (!Array.isArray(salesDraftLines) || salesDraftLines.length === 0) {
      Swal.fire("تنبيه", "أضف صنفاً واحداً على الأقل قبل الحفظ أو الإرسال", "warning");
      return;
    }

    const movementType = document.getElementById("salesPermitType")?.value || "صرف";
    const ownWh = getUserOwnWarehouse();

    if (!isDraft && movementType === "مرتجع") {
      for (let i = 0; i < salesDraftLines.length; i++) {
        const line = salesDraftLines[i];
        const checkWh = ownWh.code || line.warehouseCode;
        try {
          const res = await callApi({
            action: "checkStock",
            query: line.itemCode,
            warehouseCode: checkWh,
            userId: currentUser.id
          });
          const data = res?.data || {};
          const balances = Array.isArray(data.balances) ? data.balances : [];
          const matched = balances.find(
            b => String(b.warehouseCode || b.code || "").trim() === String(checkWh || "").trim()
          );
          const avail = matched ? Number(matched.availableQty ?? matched.qty ?? matched.balance ?? 0) : 0;
          if (isNaN(avail) || avail <= 0 || Number(line.qty) > avail) {
            Swal.fire(
              "تنبيه",
              `لا يمكن إرسال المرتجع: الصنف (${line.itemCode}) كميته (${line.qty}) تتجاوز الرصيد المتاح في مخزنك (${resolveWarehouseDisplayName(checkWh)}) وهو (${avail})`,
              "error"
            );
            return;
          }
        } catch (err) {
          Swal.fire("خطأ", `تعذر التحقق من رصيد الصنف (${line.itemCode}): ${err.message}`, "error");
          return;
        }
      }
    }

    const defaultTarget = movementType === "صرف"
      ? "INV009"
      : (movementType === "مرتجع" ? (salesDraftLines[0]?.targetCode || "") : (ownWh.code || ""));

    try {
      const res = await callApi({
        action: "saveSalesPermit",
        userId: currentUser.id,
        permitCode: salesEditingPermitCode || "",
        movementType,
        target: defaultTarget,
        isDraft: Boolean(isDraft),
        status: isDraft ? "مسودة" : "قيد المراجعة",
        items: salesDraftLines.map(l => ({
          warehouseCode: l.warehouseCode,
          itemCode: l.itemCode,
          qty: l.qty,
          target: l.targetCode || defaultTarget
        }))
      });

      if (res.status === "success") {
        Swal.fire("تم", res.message || (isDraft ? "تم حفظ المسودة" : "تم إرسال الإذن"), "success");
        resetSalesPermitForm();
        switchSalesSubTab("history");
      } else {
        Swal.fire("تنبيه", res.message || "تعذر حفظ الإذن", "error");
      }
    } catch (err) {
      Swal.fire("خطأ", err.message, "error");
    }
  }, {
    loadingText: isDraft ? "جاري حفظ المسودة..." : "جاري إرسال الإذن..."
  });
}

async function loadSalesPermitsHistory(triggerBtn) {
  if (!currentUser) return;
  const container = document.getElementById("salesPermitsHistoryList");
  if (!container) return;

  const btn = triggerBtn || document.getElementById("salesRefreshHistoryBtn");
  return await runProtectedAction(btn, async () => {
    container.innerHTML = `<div class="col-span-full text-center py-8 text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i></div>`;

    try {
      const res = await callApi({
        action: "getSalesPermits",
        userId: currentUser.id
      });
      salesPermitsCache = Array.isArray(res.data) ? res.data : [];
      renderSalesPermitsHistory(salesPermitsCache);
    } catch (err) {
      container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-xs">${escapeHtmlSales(err.message)}</div>`;
    }
  }, { loadingText: "جاري التحديث..." });
}

function filterSalesPermits(statusFilter) {
  document.querySelectorAll(".sales-filter-btn").forEach(btn => {
    const active = btn.getAttribute("data-status") === statusFilter;
    btn.className = active
      ? "sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white"
      : "sales-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700";
  });

  if (!statusFilter || statusFilter === "الكل") {
    renderSalesPermitsHistory(salesPermitsCache);
    return;
  }

  const filtered = salesPermitsCache.filter(p => {
    const st = String(p.status || "").trim();
    if (statusFilter === "مقبول") {
      return st === "مقبول" || st === "تم التأكيد";
    }
    return st === statusFilter;
  });

  renderSalesPermitsHistory(filtered);
}

function renderSalesPermitsHistory(list) {
  const container = document.getElementById("salesPermitsHistoryList");
  if (!container) return;

  if (!Array.isArray(list) || list.length === 0) {
    container.innerHTML = `<div class="col-span-full bg-slate-50 p-6 rounded-2xl text-center text-slate-500 text-xs border border-slate-100">لا توجد أذونات مطابقة</div>`;
    return;
  }

  container.innerHTML = list
    .map(permit => {
      const status = String(permit.status || "قيد المراجعة").trim();
      const lines = Array.isArray(permit.lines) ? permit.lines : [];
      const hasAnyActionTaken = lines.some(l => {
        const ls = String(l.status || "").trim();
        return ls === "مقبول" || ls === "تم التأكيد" || ls === "مرفوض";
      });

      const canEditDraft = status === "مسودة";
      const canSubmitDraft = status === "مسودة";
      const canCancelPermit = (status === "قيد المراجعة" || status === "مسودة") && !hasAnyActionTaken;

      const linesHtml = lines
        .map(l => {
          const lineWhDisplay = resolveWarehouseDisplayName(l.warehouseCode, l.warehouseName);
          return `
            <div class="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-b-0">
              <div>
                <strong class="text-slate-800">${escapeHtmlSales(l.itemName)}</strong>
                <span class="text-slate-400">[${escapeHtmlSales(l.itemCode)}]</span>
                <span class="text-blue-700 font-bold">← ${escapeHtmlSales(lineWhDisplay)}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="font-extrabold text-emerald-700">${escapeHtmlSales(l.qty)}</span>
                <span class="text-[11px] text-slate-500">${escapeHtmlSales(l.status || status)}</span>
              </div>
            </div>
          `;
        })
        .join("");

      const permitTargetDisplay = permit.target
        ? resolveWarehouseDisplayName(permit.target, permit.targetName || permit.customerName)
        : "";

      return `
        <div class="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-extrabold">#${escapeHtmlSales(permit.permitCode)}</span>
              ${getSalesStatusBadge(status)}
            </div>
            <div class="flex items-center justify-between text-xs text-slate-600">
              <span>النوع: <strong>${escapeHtmlSales(permit.movementType)}</strong></span>
              ${permitTargetDisplay ? `<span>الجهة: <strong>${escapeHtmlSales(permitTargetDisplay)}</strong></span>` : ""}
            </div>
            <div class="bg-slate-50 rounded-xl p-2.5 mt-1">
              ${linesHtml}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            ${canEditDraft ? `
              <button type="button" onclick="editSalesDraft('${escapeHtmlSales(permit.permitCode)}')"
                class="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold">
                تعديل
              </button>` : ""}
            ${canSubmitDraft ? `
              <button type="button" onclick="submitExistingSalesDraft('${escapeHtmlSales(permit.permitCode)}', this)"
                class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                إرسال للمراجعة
              </button>` : ""}
            ${canCancelPermit ? `
              <button type="button" onclick="cancelExistingSalesPermit('${escapeHtmlSales(permit.permitCode)}', this)"
                class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold">
                إلغاء الإذن
              </button>` : ""}
          </div>
        </div>
      `;
    })
    .join("");
}

function editSalesDraft(permitCode) {
  const permit = salesPermitsCache.find(p => String(p.permitCode) === String(permitCode));
  if (!permit) return;

  salesEditingPermitCode = permit.permitCode;
  salesDraftLines = (permit.lines || []).map(l => ({
    warehouseCode: l.warehouseCode,
    warehouseName: l.warehouseName || l.warehouseCode,
    targetCode: l.target || "",
    itemCode: l.itemCode,
    itemName: l.itemName || l.itemCode,
    qty: Number(l.qty) || 0
  }));

  const typeSelect = document.getElementById("salesPermitType");
  if (typeSelect) typeSelect.value = permit.movementType || "صرف";
  syncSalesTargetPlaceholder();

  const banner = document.getElementById("salesEditingBanner");
  const bannerText = document.getElementById("salesEditingBannerText");
  if (banner && bannerText) {
    bannerText.textContent = `جاري تعديل المسودة #${permit.permitCode}`;
    banner.classList.remove("hidden");
  }

  renderSalesDraftLines();
  switchSalesSubTab("create");
}

async function submitExistingSalesDraft(permitCode, triggerBtn) {
  return await runProtectedAction(triggerBtn, async () => {
    try {
      const res = await callApi({
        action: "submitSalesDraft",
        permitCode,
        userId: currentUser.id
      });
      if (res.status === "success") {
        Swal.fire("تم", res.message || "تم إرسال الإذن للمراجعة", "success");
        await loadSalesPermitsHistory();
      } else {
        Swal.fire("تنبيه", res.message || "تعذر إرسال المسودة", "error");
      }
    } catch (err) {
      Swal.fire("خطأ", err.message, "error");
    }
  }, { loadingText: "جاري الإرسال..." });
}

async function cancelExistingSalesPermit(permitCode, triggerBtn) {
  const { isConfirmed } = await Swal.fire({
    title: "تأكيد إلغاء الإذن",
    text: `هل تريد إلغاء الإذن #${permitCode}؟`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "نعم، إلغاء",
    cancelButtonText: "تراجع",
    confirmButtonColor: "#e11d48"
  });

  if (!isConfirmed) return;

  return await runProtectedAction(triggerBtn, async () => {
    try {
      const res = await callApi({
        action: "cancelSalesPermit",
        permitCode,
        userId: currentUser.id
      });
      if (res.status === "success") {
        Swal.fire("تم", res.message || "تم إلغاء الإذن", "success");
        await loadSalesPermitsHistory();
      } else {
        Swal.fire("تنبيه", res.message || "تعذر إلغاء الإذن", "error");
      }
    } catch (err) {
      Swal.fire("خطأ", err.message, "error");
    }
  }, { loadingText: "جاري الإلغاء..." });
}

async function loadMyOrders() {
  if (!currentUser) return;

  if (typeof isSalesSession === "function" && isSalesSession()) {
    await ensureSalesWarehousesLoaded();
    ensureSalesWorkspaceUI();
    populateSalesWarehouseSelect();
    await loadSalesPermitsHistory();
    return;
  }

  try {
    ensureOrderBellInTopBar(false);
  } catch (bellErr) {
    console.error("Order bell init error:", bellErr);
  }

  const container = document.getElementById("ordersList");
  if (!container) return;

  container.innerHTML = `<div class="col-span-full text-center py-10 text-slate-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;

  try {
    if (typeof callApi !== "function") {
      throw new Error("دالة الاتصال بالخادم غير متاحة");
    }

    const res = await callApi({ action: "getMyOrders", userId: currentUser.id });
    const items = Array.isArray(res?.data) ? res.data : [];
    pendingOrdersCache = items;
    renderOrderNotificationsBell(true);

    if (items.length === 0) {
      container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl text-center text-slate-500 border border-slate-100">لا توجد أوردرات مطلوبة</div>`;
      return;
    }

    container.innerHTML = items.map(item => {
      const isTransfer = String(item.movementType || "").includes("تحويل");
      const badgeClass = isTransfer
        ? "bg-purple-50 text-purple-700"
        : "bg-amber-50 text-amber-800";
      const targetLabel = isTransfer ? "تحويل إلى مخزن" : "جهة الحركة";
      const warehouseDisplay = resolveWarehouseDisplayName(item.warehouseCode, item.warehouseName);
      const targetFallback = item.customerName || item.targetName || item.entityName || "";
      const targetDisplay = item.customer ? resolveWarehouseDisplayName(item.customer, targetFallback) : "";

      return `
        <div class="bg-white p-5 rounded-2xl card-shadow border border-slate-100 flex flex-col justify-between gap-4">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-1">
              <span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-extrabold">#${escapeHtmlSales(item.orderId)}</span>
              <span class="px-2.5 py-1 rounded-lg ${badgeClass} text-xs font-extrabold">${escapeHtmlSales(item.movementType)}</span>
            </div>
            <div class="text-xs font-bold text-slate-500">${escapeHtmlSales(warehouseDisplay)}</div>
            <h3 class="font-extrabold text-slate-900 text-base">${escapeHtmlSales(item.itemName)}</h3>
            <div class="text-xs text-slate-500 space-y-1">
              <div>كود الصنف: <strong class="text-slate-800">${escapeHtmlSales(item.itemCode)}</strong></div>
              <div>الكمية: <strong class="text-emerald-700 text-sm">${escapeHtmlSales(item.requestedQty)}</strong></div>
              ${targetDisplay ? `<div>${escapeHtmlSales(targetLabel)}: <strong class="text-slate-700">${escapeHtmlSales(targetDisplay)}</strong></div>` : ""}
            </div>
          </div>

          <div class="flex gap-2">
            <button onclick='openScanModal(${JSON.stringify(item)})'
              class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition flex items-center justify-center gap-1.5">
              <i class="fa-solid fa-barcode"></i>
              <span>تأكيد</span>
            </button>
            <button onclick='rejectOrder(${item.rowIndex}, "${escapeHtmlSales(item.orderId)}", this)'
              class="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-sm transition flex items-center justify-center gap-1">
              <i class="fa-solid fa-xmark"></i>
              <span>رفض</span>
            </button>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${escapeHtmlSales(err.message)}</div>`;
  }
}

function openScanModal(item) {
  activeOrderItem = item;
  const whDisplay = resolveWarehouseDisplayName(item.warehouseCode, item.warehouseName);
  document.getElementById("scanTargetInfo").innerHTML =
    `<strong>${escapeHtmlSales(item.itemName)}</strong> | <strong>${escapeHtmlSales(item.itemCode)}</strong> | <strong>${escapeHtmlSales(whDisplay)}</strong> | <strong>${escapeHtmlSales(item.movementType)}</strong> | <strong>${escapeHtmlSales(item.requestedQty)}</strong>`;
  document.getElementById("scannedCodeInput").value = "";
  document.getElementById("scanModal").classList.remove("hidden");
  setTimeout(() => document.getElementById("scannedCodeInput").focus(), 100);
}

function closeScanModal() {
  stopCamera();
  activeOrderItem = null;
  document.getElementById("scanModal").classList.add("hidden");
}

async function submitScanConfirmation(triggerBtn) {
  if (!activeOrderItem) return;
  const scannedCode = document.getElementById("scannedCodeInput").value.trim();
  if (!scannedCode) return;

  const btn = triggerBtn || document.querySelector("#scanModal button[onclick*='submitScanConfirmation']");
  return await runProtectedAction(btn, async () => {
    try {
      const res = await callApi({
        action: "confirmScan",
        rowIndex: activeOrderItem.rowIndex,
        scannedCode: scannedCode,
        userId: currentUser.id
      });

      if (res.status === "success") {
        Swal.fire("", res.message, "success");
        closeScanModal();
        await loadMyOrders();
      } else {
        Swal.fire("", res.message, "error");
        document.getElementById("scannedCodeInput").select();
      }
    } catch (err) {
      Swal.fire("", err.message, "error");
    }
  }, { loadingText: "جاري التأكيد..." });
}

async function rejectOrder(rowIndex, orderId, triggerBtn) {
  const { value: reason, isConfirmed } = await Swal.fire({
    title: `#${orderId}`,
    input: "text",
    showCancelButton: true,
    confirmButtonText: "رفض",
    cancelButtonText: "إلغاء",
    confirmButtonColor: "#e11d48"
  });

  if (!isConfirmed) return;

  return await runProtectedAction(triggerBtn, async () => {
    try {
      const res = await callApi({
        action: "rejectOrder",
        rowIndex: rowIndex,
        reason: reason || "",
        userId: currentUser.id
      });

      if (res.status === "success") {
        Swal.fire("", res.message, "success");
        await loadMyOrders();
      } else {
        Swal.fire("", res.message, "error");
      }
    } catch (err) {
      Swal.fire("", err.message, "error");
    }
  }, { loadingText: "جاري الرفض..." });
}