let manualDraftLines = [];
let manualResolvedItem = null;
let manualSearchResults = [];
let manualSearchReqSeq = 0;

function escapeHtmlManual(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeManualType(typeValue) {
  return String(typeValue || "").trim();
}

function isManualSupplyType(typeValue) {
  const t = normalizeManualType(typeValue);
  return t === "توريد" || t === "أذن توريد" || t === "إذن توريد";
}

function isManualIssueType(typeValue) {
  const t = normalizeManualType(typeValue);
  return t === "صرف" || t === "أذن صرف" || t === "إذن صرف";
}

function isManualReturnType(typeValue) {
  const t = normalizeManualType(typeValue);
  return t === "مرتجع" || t === "أذن مرتجع" || t === "إذن مرتجع";
}

function isManualTransferType(typeValue) {
  const t = normalizeManualType(typeValue);
  return t === "تحويل" || t === "أذن تحويل" || t === "إذن تحويل";
}

function isDisallowedManualType(typeValue) {
  return isManualTransferType(typeValue) || isManualReturnType(typeValue);
}

function restrictManualMovementTypes() {
  const typeSelect = document.getElementById("manualType");
  if (!typeSelect) return;

  Array.from(typeSelect.options).forEach(opt => {
    const val = normalizeManualType(opt.value);
    const txt = normalizeManualType(opt.text);
    if (isDisallowedManualType(val) || isDisallowedManualType(txt)) {
      opt.remove();
    }
  });

  if (isDisallowedManualType(typeSelect.value)) {
    const firstAllowed = Array.from(typeSelect.options).find(o => !isDisallowedManualType(o.value));
    if (firstAllowed) {
      typeSelect.value = firstAllowed.value;
    }
  }
}

function syncManualRequiredAttributes() {
  const itemInput = document.getElementById("manualItemCode");
  const qtyInput = document.getElementById("manualQty");
  const hasDraftLines = Array.isArray(manualDraftLines) && manualDraftLines.length > 0;

  if (itemInput) {
    if (hasDraftLines) {
      itemInput.removeAttribute("required");
      itemInput.required = false;
    } else {
      itemInput.setAttribute("required", "required");
      itemInput.required = true;
    }
  }

  if (qtyInput) {
    if (hasDraftLines) {
      qtyInput.removeAttribute("required");
      qtyInput.required = false;
    } else {
      qtyInput.setAttribute("required", "required");
      qtyInput.required = true;
    }
  }
}

function getManualSelectedWarehouseCode() {
  const whSelect = document.getElementById("manualWarehouse");
  return String(whSelect?.value || "").trim();
}

function getManualSelectedWarehouseLabel() {
  const whSelect = document.getElementById("manualWarehouse");
  const code = String(whSelect?.value || "").trim();
  return String(whSelect?.options?.[whSelect.selectedIndex]?.text || code || "").trim();
}

function extractAvailableQtyForWarehouse(entry, warehouseCode) {
  const wh = String(warehouseCode || "").trim();
  const balances = Array.isArray(entry?.balances)
    ? entry.balances
    : Array.isArray(entry?.item?.balances)
    ? entry.item.balances
    : [];

  if (balances.length > 0 && wh) {
    const matched = balances.find(
      b => String(b?.warehouseCode || b?.code || "").trim() === wh
    );
    if (matched) {
      const q = Number(matched.availableQty ?? matched.qty ?? matched.balance ?? 0);
      return Number.isNaN(q) ? 0 : q;
    }
    return 0;
  }

  const directQty = Number(
    entry?.availableQty ??
      entry?.warehouseQty ??
      entry?.qty ??
      entry?.balance ??
      entry?.item?.availableQty ??
      entry?.item?.qty ??
      NaN
  );

  return Number.isNaN(directQty) ? null : directQty;
}

function normalizeManualStockEntries(data, warehouseCode) {
  const rawList = Array.isArray(data?.results)
    ? data.results
    : Array.isArray(data?.items)
    ? data.items
    : data?.item
    ? [{ item: data.item, balances: data.balances || [] }]
    : [];

  const map = new Map();

  rawList.forEach(row => {
    const itemObj = row?.item && typeof row.item === "object" ? row.item : row;
    const code = String(itemObj?.code || itemObj?.itemCode || row?.code || "").trim();
    const name = String(itemObj?.name || itemObj?.itemName || row?.name || code).trim();
    const barcode = String(itemObj?.barcode || row?.barcode || "").trim();
    if (!code && !name) return;

    const balances = Array.isArray(row?.balances)
      ? row.balances
      : Array.isArray(itemObj?.balances)
      ? itemObj.balances
      : [];

    const avail = extractAvailableQtyForWarehouse(
      { item: itemObj, balances, availableQty: row?.availableQty ?? itemObj?.availableQty },
      warehouseCode
    );

    const key = code || name;
    const prev = map.get(key);
    const resolvedAvail =
      avail !== null
        ? avail
        : prev?.availableQty !== null && prev?.availableQty !== undefined
        ? prev.availableQty
        : null;

    map.set(key, {
      code: code || prev?.code || "",
      name: name || prev?.name || code,
      barcode: barcode || prev?.barcode || "",
      availableQty: resolvedAvail,
      balances: balances.length ? balances : prev?.balances || []
    });
  });

  return Array.from(map.values());
}

function updateManualSelectedItemBanner() {
  const banner = document.getElementById("manualSelectedItemBanner");
  if (!banner) return;

  if (!manualResolvedItem) {
    banner.classList.add("hidden");
    banner.innerHTML = "";
    return;
  }

  const whLabel = getManualSelectedWarehouseLabel();
  const qtyText =
    manualResolvedItem.availableQty !== null && manualResolvedItem.availableQty !== undefined
      ? `الرصيد المتاح${whLabel ? ` (${whLabel})` : ""}: <strong>${escapeHtmlManual(manualResolvedItem.availableQty)}</strong>`
      : "";

  banner.classList.remove("hidden");
  banner.innerHTML = `
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-extrabold text-slate-900">${escapeHtmlManual(manualResolvedItem.name)}</span>
      <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px]">${escapeHtmlManual(manualResolvedItem.code)}</span>
      ${qtyText ? `<span class="text-emerald-700 font-bold">${qtyText}</span>` : ""}
    </div>
    <button type="button" onclick="clearManualResolvedItem()" class="text-xs text-rose-600 hover:underline font-bold">تغيير</button>
  `;
}

function clearManualResolvedItem(clearInputValue = false) {
  manualResolvedItem = null;
  const itemInput = document.getElementById("manualItemCode");
  if (itemInput) {
    delete itemInput.dataset.resolvedCode;
    delete itemInput.dataset.resolvedName;
    if (clearInputValue) itemInput.value = "";
  }
  updateManualSelectedItemBanner();
}

function selectManualSearchItem(index) {
  const chosen = manualSearchResults[index];
  if (!chosen) return;

  manualResolvedItem = chosen;
  const itemInput = document.getElementById("manualItemCode");
  if (itemInput) {
    itemInput.value = chosen.name || chosen.code;
    itemInput.dataset.resolvedCode = chosen.code;
    itemInput.dataset.resolvedName = chosen.name || chosen.code;
  }

  hideManualSearchDropdown();
  updateManualSelectedItemBanner();
}

function hideManualSearchDropdown() {
  const dd = document.getElementById("manualItemDropdown");
  if (dd) dd.classList.add("hidden");
}

function renderManualSearchDropdown(list, statusMsg = "") {
  const dd = document.getElementById("manualItemDropdown");
  if (!dd) return;

  manualSearchResults = Array.isArray(list) ? list : [];
  dd.classList.remove("hidden");

  if (statusMsg) {
    dd.innerHTML = `<div class="p-3 text-xs text-slate-500 text-center">${escapeHtmlManual(statusMsg)}</div>`;
    return;
  }

  if (!manualSearchResults.length) {
    dd.innerHTML = `<div class="p-3 text-xs text-rose-600 font-bold text-center">لا توجد أصناف متاحة مطابقة للبحث في هذا المخزن</div>`;
    return;
  }

  dd.innerHTML = manualSearchResults
    .map(
      (item, idx) => `
      <button type="button" onmousedown="event.preventDefault(); selectManualSearchItem(${idx})"
        class="w-full text-right px-3.5 py-2.5 hover:bg-blue-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 transition">
        <div class="min-w-0">
          <div class="text-xs font-extrabold text-slate-800 truncate">${escapeHtmlManual(item.name)}</div>
          <div class="text-[11px] text-slate-500">كود: <strong class="text-blue-700">${escapeHtmlManual(item.code)}</strong></div>
        </div>
        <span class="shrink-0 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
          متاح: ${escapeHtmlManual(item.availableQty ?? 0)}
        </span>
      </button>
    `
    )
    .join("");
}

async function searchManualAvailableItems(queryOverride, autoPickExact = false) {
  const itemInput = document.getElementById("manualItemCode");
  const movementType = document.getElementById("manualType")?.value || "";
  const warehouseCode = getManualSelectedWarehouseCode();
  const query = String(queryOverride ?? itemInput?.value ?? "").trim();

  if (!query) {
    hideManualSearchDropdown();
    Swal.fire("تنبيه", "اكتب اسم الصنف أو الكود أو الباركود أولاً ثم اضغط على زر البحث", "warning");
    return [];
  }

  const reqId = ++manualSearchReqSeq;
  renderManualSearchDropdown([], "جاري البحث عن الأصناف...");

  try {
    const res = await callApi({
      action: "checkStock",
      query,
      warehouseCode,
      userId: currentUser?.id || ""
    });

    if (reqId !== manualSearchReqSeq) return [];

    const normalized = normalizeManualStockEntries(res?.data || {}, warehouseCode);
    const qLower = query.toLowerCase();

    const matchedByText = normalized.filter(it => {
      const n = String(it.name || "").toLowerCase();
      const c = String(it.code || "").toLowerCase();
      const b = String(it.barcode || "").toLowerCase();
      return n.includes(qLower) || c.includes(qLower) || (b && b.includes(qLower));
    });

    const sourceList = matchedByText.length ? matchedByText : normalized;

    const availableOnly = isManualSupplyType(movementType)
      ? sourceList
      : sourceList.filter(it => it.availableQty === null || Number(it.availableQty) > 0);

    if (autoPickExact && availableOnly.length > 0) {
      const exact =
        availableOnly.find(
          it =>
            String(it.code).toLowerCase() === qLower ||
            String(it.barcode).toLowerCase() === qLower ||
            String(it.name).toLowerCase() === qLower
        ) || availableOnly[0];

      manualSearchResults = availableOnly;
      selectManualSearchItem(availableOnly.indexOf(exact));
      return availableOnly;
    }

    renderManualSearchDropdown(availableOnly);
    return availableOnly;
  } catch (err) {
    if (reqId === manualSearchReqSeq) {
      renderManualSearchDropdown([], err.message || "تعذر جلب الأصناف");
    }
    return [];
  }
}

async function triggerManualSearchButton() {
  const itemInput = document.getElementById("manualItemCode");
  const query = String(itemInput?.value || "").trim();
  if (!query) {
    Swal.fire("تنبيه", "اكتب اسم الصنف أو الكود أو الباركود أولاً ثم انقر على زر البحث", "warning");
    itemInput?.focus();
    return;
  }
  await searchManualAvailableItems(query, false);
}

async function openManualBarcodeScanner() {
  if (typeof Html5Qrcode === "undefined") {
    const { value: code, isConfirmed } = await Swal.fire({
      title: "إدخال باركود أو كود الصنف",
      input: "text",
      inputPlaceholder: "أدخل كود الصنف أو الباركود...",
      showCancelButton: true,
      confirmButtonText: "تأكيد الصنف",
      cancelButtonText: "إلغاء"
    });
    if (isConfirmed && code && String(code).trim()) {
      const cleanCode = String(code).trim();
      const itemInput = document.getElementById("manualItemCode");
      if (itemInput) itemInput.value = cleanCode;
      await searchManualAvailableItems(cleanCode, true);
    }
    return;
  }

  let scannedValue = "";
  let cameraStarted = false;

  await Swal.fire({
    title: "مسح باركود الصنف بالكاميرا",
    html: `
      <div id="manualQuickCam" style="width:100%;min-height:220px;border-radius:12px;overflow:hidden;background:#0f172a;"></div>
      <div id="manualCamStatus" class="mt-2 text-xs text-slate-500">جاري تشغيل الكاميرا...</div>
    `,
    showCancelButton: true,
    showConfirmButton: false,
    cancelButtonText: "إغلاق",
    didOpen: async () => {
      const statusEl = document.getElementById("manualCamStatus");
      try {
        if (typeof stopCamera === "function") {
          await stopCamera();
        }
        html5QrCode = new Html5Qrcode("manualQuickCam");
        await html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 140 } },
          async (decodedText) => {
            scannedValue = String(decodedText || "").trim();
            if (!scannedValue) return;
            if (typeof stopCamera === "function") {
              await stopCamera();
            }
            Swal.close();
          },
          () => {}
        );
        cameraStarted = true;
        if (statusEl) statusEl.textContent = "وجّه الكاميرا نحو الباركود";
      } catch (e) {
        if (statusEl) {
          statusEl.textContent = "تعذر فتح الكاميرا (تأكد من صلاحية الكاميرا واتصال HTTPS)";
        }
      }
    },
    willClose: async () => {
      if (cameraStarted && typeof stopCamera === "function") {
        await stopCamera();
      }
    }
  });

  if (scannedValue) {
    const itemInput = document.getElementById("manualItemCode");
    if (itemInput) {
      itemInput.value = scannedValue;
    }
    const foundList = await searchManualAvailableItems(scannedValue, true);
    if (!foundList.length) {
      Swal.fire("تنبيه", "لم يتم العثور على صنف مطابق بهذا الباركود في المخزن", "warning");
    }
  }
}

function ensureManualItemPickerUI() {
  const itemInput = document.getElementById("manualItemCode");
  if (!itemInput || itemInput.dataset.manualPickerReady === "true") return;
  itemInput.dataset.manualPickerReady = "true";

  const parent = itemInput.parentElement;
  if (!parent) return;

  parent.classList.add("relative");
  itemInput.placeholder = "اكتب اسم الصنف أو الكود أو امسح الباركود...";

  const rowWrap = document.createElement("div");
  rowWrap.className = "flex items-center gap-2";

  itemInput.parentNode.insertBefore(rowWrap, itemInput);
  itemInput.classList.add("flex-1");
  rowWrap.appendChild(itemInput);

  const searchBtn = document.createElement("button");
  searchBtn.type = "button";
  searchBtn.id = "manualSearchItemBtn";
  searchBtn.title = "بحث عن الصنف";
  searchBtn.onclick = triggerManualSearchButton;
  searchBtn.style.backgroundColor = "#111827";
  searchBtn.style.color = "#ffffff";
  searchBtn.className =
    "shrink-0 w-11 h-11 rounded-xl hover:opacity-90 transition flex items-center justify-center shadow-sm";
  searchBtn.innerHTML = `<i class="fa-solid fa-magnifying-glass text-sm"></i>`;
  rowWrap.appendChild(searchBtn);

  const scanBtn = document.createElement("button");
  scanBtn.type = "button";
  scanBtn.id = "manualScanBarcodeBtn";
  scanBtn.title = "مسح باركود الصنف";
  scanBtn.onclick = openManualBarcodeScanner;
  scanBtn.style.backgroundColor = "#4f46e5";
  scanBtn.style.color = "#ffffff";
  scanBtn.className =
    "shrink-0 w-11 h-11 rounded-xl hover:opacity-90 transition flex items-center justify-center shadow-sm";
  scanBtn.innerHTML = `<i class="fa-solid fa-barcode text-base"></i>`;
  rowWrap.appendChild(scanBtn);

  const dropdown = document.createElement("div");
  dropdown.id = "manualItemDropdown";
  dropdown.className =
    "hidden absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-60 overflow-y-auto z-50 text-right";
  parent.appendChild(dropdown);

  const banner = document.createElement("div");
  banner.id = "manualSelectedItemBanner";
  banner.className =
    "hidden mt-1.5 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs flex items-center justify-between gap-2";
  parent.appendChild(banner);

  itemInput.addEventListener("input", () => {
    const val = itemInput.value.trim();
    if (
      manualResolvedItem &&
      val !== manualResolvedItem.name &&
      val !== manualResolvedItem.code
    ) {
      clearManualResolvedItem(false);
    }
    if (!val) {
      hideManualSearchDropdown();
    }
  });

  itemInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const dd = document.getElementById("manualItemDropdown");
      const isOpen = dd && !dd.classList.contains("hidden");
      if (isOpen && manualSearchResults.length > 0) {
        selectManualSearchItem(0);
      } else if (itemInput.value.trim()) {
        await searchManualAvailableItems(itemInput.value.trim(), false);
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (!parent.contains(e.target)) {
      hideManualSearchDropdown();
    }
  });

  const whSelect = document.getElementById("manualWarehouse");
  if (whSelect && whSelect.dataset.manualWhBound !== "true") {
    whSelect.dataset.manualWhBound = "true";
    whSelect.addEventListener("change", () => {
      clearManualResolvedItem(false);
      hideManualSearchDropdown();
    });
  }

  syncManualRequiredAttributes();
}

function ensureManualMultiItemsUI() {
  restrictManualMovementTypes();
  ensureManualItemPickerUI();

  const form = document.getElementById("manualForm");
  const submitBtn = document.getElementById("manualSubmitBtn");
  if (!form || !submitBtn) return;

  if (!document.getElementById("manualMultiItemsSection")) {
    const section = document.createElement("div");
    section.id = "manualMultiItemsSection";
    section.className = "my-4 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3";
    section.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-slate-800">بنود الإذن اليدوي (يمكن إضافة أكثر من صنف)</span>
        <button type="button" id="manualAddItemLineBtn" onclick="addManualItemLine()"
          class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition flex items-center gap-1.5">
          <i class="fa-solid fa-plus"></i>
          <span>إضافة صنف للقائمة</span>
        </button>
      </div>
      <div class="overflow-x-auto bg-white rounded-xl border border-slate-200">
        <table class="w-full text-right text-xs">
          <thead class="bg-slate-100 text-slate-700 font-extrabold">
            <tr>
              <th class="py-2 px-3">#</th>
              <th class="py-2 px-3">المخزن</th>
              <th class="py-2 px-3">كود الصنف / الباركود</th>
              <th class="py-2 px-3">الكمية</th>
              <th class="py-2 px-3">إجراء</th>
            </tr>
          </thead>
          <tbody id="manualLinesTableBody" class="divide-y divide-slate-100"></tbody>
        </table>
      </div>
    `;

    submitBtn.parentElement.insertBefore(section, submitBtn);
    renderManualLinesTable();
  }

  const targetBox = document.getElementById("manualTargetBox");
  if (targetBox && !document.getElementById("manualCashCustomerNote")) {
    const note = document.createElement("div");
    note.id = "manualCashCustomerNote";
    note.className = "hidden mt-1 text-xs font-bold text-blue-700";
    note.textContent = "جهة الصرف الثابتة: عميل نقدي (INV009)";
    targetBox.appendChild(note);
  }
}

function renderManualLinesTable() {
  syncManualRequiredAttributes();
  const tbody = document.getElementById("manualLinesTableBody");
  if (!tbody) return;

  if (!Array.isArray(manualDraftLines) || manualDraftLines.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-4 px-3 text-center text-slate-400">
          لم تُضف أصناف للقائمة بعد — أضف أكثر من صنف أو اكتب صنفاً واحداً ونفّذ الإذن مباشرة
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = manualDraftLines
    .map((line, idx) => {
      const displayItem = line.itemName && line.itemName !== line.itemCode
        ? `${line.itemName} (${line.itemCode})`
        : line.itemCode;
      return `
        <tr class="hover:bg-slate-50">
          <td class="py-2 px-3 font-bold text-slate-500">${idx + 1}</td>
          <td class="py-2 px-3 font-bold text-slate-800">${escapeHtmlManual(line.warehouseLabel)}</td>
          <td class="py-2 px-3 font-extrabold text-blue-700">${escapeHtmlManual(displayItem)}</td>
          <td class="py-2 px-3 font-extrabold text-emerald-700">${escapeHtmlManual(line.qty)}</td>
          <td class="py-2 px-3">
            <button type="button" onclick="removeManualItemLine(${idx})"
              class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold">
              حذف
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function resolveCurrentManualInputItem() {
  const itemInput = document.getElementById("manualItemCode");
  const rawVal = String(itemInput?.value || "").trim();
  if (!rawVal) return null;

  if (
    manualResolvedItem &&
    (rawVal === manualResolvedItem.name || rawVal === manualResolvedItem.code)
  ) {
    return manualResolvedItem;
  }

  const list = await searchManualAvailableItems(rawVal, true);
  if (list && list.length > 0 && manualResolvedItem) {
    return manualResolvedItem;
  }

  return { code: rawVal, name: rawVal, availableQty: null };
}

async function addManualItemLine() {
  ensureManualMultiItemsUI();

  const whSelect = document.getElementById("manualWarehouse");
  const itemInput = document.getElementById("manualItemCode");
  const qtyInput = document.getElementById("manualQty");

  const rawCode = String(itemInput?.value || "").trim();
  const qty = Number(qtyInput?.value);

  if (!rawCode) {
    Swal.fire("تنبيه", "يرجى البحث عن الصنف أو مسح الباركود أولاً", "warning");
    return;
  }

  if (!qty || Number.isNaN(qty) || qty <= 0) {
    Swal.fire("تنبيه", "يرجى إدخال كمية صحيحة أكبر من صفر", "warning");
    return;
  }

  const resolved = await resolveCurrentManualInputItem();
  const itemCode = resolved?.code || rawCode;
  const itemName = resolved?.name || itemCode;
  const warehouseCode = String(whSelect?.value || "").trim();
  const warehouseLabel = getManualSelectedWarehouseLabel();

  manualDraftLines.push({
    warehouseCode,
    warehouseLabel,
    itemCode,
    itemName,
    qty
  });

  clearManualResolvedItem(true);
  if (qtyInput) qtyInput.value = "";
  hideManualSearchDropdown();
  renderManualLinesTable();
  if (itemInput) itemInput.focus();
}

function removeManualItemLine(index) {
  manualDraftLines.splice(index, 1);
  renderManualLinesTable();
}

async function collectManualLinesForSubmit() {
  const whSelect = document.getElementById("manualWarehouse");
  const itemInput = document.getElementById("manualItemCode");
  const qtyInput = document.getElementById("manualQty");

  const lines = [...manualDraftLines];
  const currentCode = String(itemInput?.value || "").trim();
  const currentQty = Number(qtyInput?.value);

  if (currentCode && !Number.isNaN(currentQty) && currentQty > 0) {
    const resolved = await resolveCurrentManualInputItem();
    const warehouseCode = String(whSelect?.value || "").trim();
    const warehouseLabel = getManualSelectedWarehouseLabel();
    lines.push({
      warehouseCode,
      warehouseLabel,
      itemCode: resolved?.code || currentCode,
      itemName: resolved?.name || resolved?.code || currentCode,
      qty: currentQty
    });
  }

  return lines;
}

function toggleManualTargetField() {
  ensureManualMultiItemsUI();

  const typeSelect = document.getElementById("manualType");
  const type = typeSelect ? typeSelect.value : "";
  const targetBox = document.getElementById("manualTargetBox");
  const targetLabel = document.getElementById("manualTargetLabel");
  const targetInput = document.getElementById("manualTarget");
  const cashNote = document.getElementById("manualCashCustomerNote");

  if (isManualSupplyType(type)) {
    targetBox.classList.add("hidden");
    targetInput.readOnly = false;
    targetInput.classList.remove("bg-slate-100", "font-bold", "text-slate-700", "cursor-not-allowed");
    targetInput.value = "";
    if (cashNote) cashNote.classList.add("hidden");
  } else {
    targetBox.classList.remove("hidden");
    targetLabel.textContent = "جهة الحركة";
    targetInput.placeholder = "INV009";
    targetInput.value = "INV009";
    targetInput.readOnly = true;
    targetInput.classList.add("bg-slate-100", "font-bold", "text-slate-700", "cursor-not-allowed");
    if (cashNote) cashNote.classList.remove("hidden");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  restrictManualMovementTypes();
  ensureManualMultiItemsUI();
  const typeSelect = document.getElementById("manualType");
  if (typeSelect) {
    typeSelect.addEventListener("change", toggleManualTargetField);
    toggleManualTargetField();
  }
});

document.getElementById("manualForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  ensureManualMultiItemsUI();

  const movementType = document.getElementById("manualType").value;
  if (isDisallowedManualType(movementType)) {
    Swal.fire("تنبيه", "هذا النوع من الحركات غير متاح في الأذونات اليدوية", "warning");
    return;
  }

  const warehouseCode = document.getElementById("manualWarehouse").value;
  const targetInput = document.getElementById("manualTarget");
  const target = isManualIssueType(movementType)
    ? "INV009"
    : targetInput.value.trim();
  const notes = document.getElementById("manualNotes").value.trim();
  const lines = await collectManualLinesForSubmit();
  if (!lines) return;

  if (lines.length === 0) {
    Swal.fire("تنبيه", "يرجى اختيار صنف وإدخال كمية أو إضافتهما إلى القائمة أولاً", "warning");
    return;
  }

  const btn = document.getElementById("manualSubmitBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

  try {
    const res = await callApi({
      action: "createManualMovement",
      userId: currentUser.id,
      movementType,
      warehouseCode,
      itemCode: lines[0].itemCode,
      qty: Number(lines[0].qty),
      target,
      notes,
      items: lines.map(l => ({
        warehouseCode: l.warehouseCode || warehouseCode,
        itemCode: l.itemCode,
        qty: Number(l.qty),
        target,
        notes
      }))
    });

    if (res.status === "success") {
      Swal.fire("", res.message, "success");
      manualDraftLines = [];
      clearManualResolvedItem(true);
      renderManualLinesTable();
      document.getElementById("manualQty").value = "";
      if (isManualIssueType(movementType)) {
        targetInput.value = "INV009";
      } else {
        targetInput.value = "";
      }
      document.getElementById("manualNotes").value = "";
    } else {
      Swal.fire("", res.message || "", "error");
    }
  } catch (err) {
    Swal.fire("", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-check"></i><span>تنفيذ الإذن</span>`;
  }
});
