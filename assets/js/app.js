function switchTab(tab) {
  let targetTab = tab || "orders";
  const salesOnly = typeof isSalesUser === "function" ? isSalesUser() : false;
  const allowedSalesTabs = ["orders", "stock"];

  if (salesOnly && !allowedSalesTabs.includes(targetTab)) {
    targetTab = "stock";
  }

  document.getElementById("ordersTab").classList.toggle("hidden", targetTab !== "orders");
  document.getElementById("manualTab").classList.toggle("hidden", targetTab !== "manual");
  document.getElementById("stockTab").classList.toggle("hidden", targetTab !== "stock");
  document.getElementById("damagedTab").classList.toggle("hidden", targetTab !== "damaged");
  document.getElementById("operationsTab").classList.toggle("hidden", targetTab !== "operations");

  const activeClass = "px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 text-white transition";
  const inactiveClass = "px-4 py-2 rounded-xl text-sm font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
  const damagedActiveClass = "px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 text-white transition";
  const operationsActiveClass = "px-4 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white transition";

  document.getElementById("tabOrdersBtn").className = targetTab === "orders" ? activeClass : inactiveClass;
  document.getElementById("tabManualBtn").className = targetTab === "manual" ? activeClass : inactiveClass;
  document.getElementById("tabStockBtn").className = targetTab === "stock" ? activeClass : inactiveClass;
  document.getElementById("tabDamagedBtn").className = targetTab === "damaged" ? damagedActiveClass : inactiveClass;
  document.getElementById("tabOperationsBtn").className = targetTab === "operations" ? operationsActiveClass : inactiveClass;

  if (typeof applyUserRolePermissions === "function") {
    applyUserRolePermissions();
  }

  if (targetTab === "orders" && typeof loadMyOrders === "function") {
    loadMyOrders();
  } else if (targetTab === "stock") {
    if (typeof loadStockFilters === "function") {
      loadStockFilters();
    } else if (typeof populateStockFilters === "function") {
      populateStockFilters();
    }
  } else if (targetTab === "damaged" && typeof loadDamagedItems === "function") {
    loadDamagedItems();
  } else if (targetTab === "operations" && typeof loadWarehouseOperations === "function") {
    loadWarehouseOperations();
  }
}

(function initFloatingQuickActions() {
  let headerObserverAttached = false;

  function goToMyPermits() {
    const dd = document.getElementById("orderBellDropdown");
    if (dd) {
      dd.classList.add("hidden");
    }
    if (typeof window.orderBellOpen !== "undefined") {
      window.orderBellOpen = false;
    }

    if (typeof navigateToMyPermitsPage === "function") {
      navigateToMyPermitsPage();
      return;
    }

    switchTab("orders");
    if (typeof isSalesSession === "function" && isSalesSession() && typeof switchSalesSubTab === "function") {
      switchSalesSubTab("history");
    }
  }

  function syncNotificationRippleState() {
    const toggleBtn = document.getElementById("fabMainToggleBtn");
    const bellBtn = document.getElementById("fabRelocatedNotifBtn") || document.getElementById("orderBellBtn");
    const badgeEl = document.getElementById("orderBellBadge") || (bellBtn ? bellBtn.querySelector("span") : null);
    const listEl = document.getElementById("orderBellList");

    let hasNotifs = false;

    if (badgeEl) {
      const badgeNum = Number((badgeEl.textContent || "").trim());
      if (!isNaN(badgeNum) && badgeNum > 0) {
        hasNotifs = true;
      }
    }

    if (!hasNotifs && Array.isArray(window.pendingOrdersCache) && window.pendingOrdersCache.length > 0) {
      hasNotifs = true;
    }

    if (!hasNotifs && listEl) {
      const txt = (listEl.textContent || "").trim();
      const hasOrderItems =
        listEl.querySelectorAll("button, a, [data-order-id]").length > 0 &&
        !/لا توجد أوردرات/i.test(txt);
      if (hasOrderItems) {
        hasNotifs = true;
      }
    }

    if (toggleBtn) {
      toggleBtn.classList.toggle("has-notifications", hasNotifs);
    }
    if (bellBtn) {
      bellBtn.classList.toggle("has-notifications", hasNotifs);
    }
  }

  function relocateHeaderActionsIntoFab(menuEl) {
    const header = document.querySelector("#appSection > header");
    if (!header || !menuEl) return;

    const topBar = header.firstElementChild;
    if (!topBar) return;

    const notifCandidates = Array.from(topBar.querySelectorAll("button, [role='button']")).filter((el) => {
      if (el.closest("#fabQuickContainer")) return false;
      const hasBellIcon = !!el.querySelector(".fa-bell");
      const hasNotifAttr =
        el.id === "orderBellBtn" ||
        /notif/i.test(el.id || "") ||
        /notif/i.test(el.className || "") ||
        el.hasAttribute("data-notifications-trigger");
      return hasBellIcon || hasNotifAttr;
    });

    const originalBellBtn = notifCandidates[0];
    if (originalBellBtn && !document.getElementById("fabRelocatedNotifBtn")) {
      originalBellBtn.id = "fabRelocatedNotifBtn";
      originalBellBtn.className = "fab-action-item relative";
      originalBellBtn.setAttribute("role", "menuitem");
      if (!originalBellBtn.getAttribute("title")) {
        originalBellBtn.setAttribute("title", "الإشعارات");
      }
      originalBellBtn.setAttribute("aria-label", "الإشعارات");

      Array.from(originalBellBtn.childNodes).forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
          node.remove();
        } else if (
          node.nodeType === Node.ELEMENT_NODE &&
          node.tagName === "SPAN" &&
          !/badge|count|notif|bg-rose-600/i.test(node.className || "") &&
          !/^\d+$/.test(node.textContent.trim())
        ) {
          node.remove();
        }
      });

      const bellIcon = originalBellBtn.querySelector(".fa-bell");
      if (bellIcon) {
        bellIcon.classList.add("text-amber-500");
      }

      menuEl.insertBefore(originalBellBtn, menuEl.firstChild);
    }

    const headerLogoutBtn = topBar.querySelector("button[onclick*='logout'], button[id*='logout']");
    if (headerLogoutBtn && !headerLogoutBtn.closest("#fabQuickContainer")) {
      headerLogoutBtn.classList.add("hidden");
    }

    syncNotificationRippleState();
  }

  function buildFabIfNeeded() {
    const appSection = document.getElementById("appSection");
    if (!appSection) return;

    let container = document.getElementById("fabQuickContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "fabQuickContainer";
      container.className = "fab-stack-container";

      container.innerHTML = `
        <button type="button" id="fabMainToggleBtn" class="fab-main-btn" title="خيارات سريعة" aria-label="خيارات سريعة">
          <i id="fabMainIcon" class="fa-solid fa-plus text-base"></i>
        </button>
        <div id="fabActionsMenu" class="fab-actions-list" role="menu">
          <button type="button" id="fabLogoutBtn" class="fab-action-item logout-item" role="menuitem" title="تسجيل الخروج" aria-label="تسجيل الخروج">
            <i class="fa-solid fa-right-from-bracket"></i>
          </button>
          <button type="button" id="fabCheckNetBtn" class="fab-action-item" role="menuitem" title="فحص الإنترنت" aria-label="فحص الإنترنت">
            <i class="fa-solid fa-wifi text-blue-600"></i>
          </button>
        </div>
      `;

      appSection.appendChild(container);
    }

    const menuEl = document.getElementById("fabActionsMenu");
    relocateHeaderActionsIntoFab(menuEl);

    if (!document.getElementById("fabRelocatedNotifBtn") && !document.getElementById("fabNotificationsFallbackBtn")) {
      const fallbackBtn = document.createElement("button");
      fallbackBtn.type = "button";
      fallbackBtn.id = "fabNotificationsFallbackBtn";
      fallbackBtn.className = "fab-action-item";
      fallbackBtn.setAttribute("role", "menuitem");
      fallbackBtn.setAttribute("title", "الإشعارات");
      fallbackBtn.setAttribute("aria-label", "الإشعارات");
      fallbackBtn.innerHTML = `<i class="fa-solid fa-bell text-amber-500"></i>`;

      const netBtn = document.getElementById("fabCheckNetBtn");
      if (netBtn) {
        menuEl.insertBefore(fallbackBtn, netBtn);
      } else {
        menuEl.appendChild(fallbackBtn);
      }

      fallbackBtn.addEventListener("click", () => {
        setMenuOpen(false);
        relocateHeaderActionsIntoFab(menuEl);
        goToMyPermits();
      });
    }

    const toggleBtn = document.getElementById("fabMainToggleBtn");
    const iconEl = document.getElementById("fabMainIcon");

    function setMenuOpen(open) {
      menuEl.classList.toggle("is-open", open);
      iconEl.className = open ? "fa-solid fa-xmark text-base" : "fa-solid fa-plus text-base";
    }

    if (toggleBtn && !toggleBtn.dataset.fabBound) {
      toggleBtn.dataset.fabBound = "true";
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        relocateHeaderActionsIntoFab(menuEl);
        setMenuOpen(!menuEl.classList.contains("is-open"));
      });
    }

    if (!document.body.dataset.fabDocBound) {
      document.body.dataset.fabDocBound = "true";
      document.addEventListener("click", (e) => {
        const openPanel = document.getElementById("orderBellDropdown");
        const clickedInsidePanel = openPanel && openPanel.contains(e.target);
        if (!container.contains(e.target) && !clickedInsidePanel) {
          setMenuOpen(false);
        }
      });
    }

    const logoutBtn = document.getElementById("fabLogoutBtn");
    if (logoutBtn && !logoutBtn.dataset.fabBound) {
      logoutBtn.dataset.fabBound = "true";
      logoutBtn.addEventListener("click", () => {
        setMenuOpen(false);
        if (typeof logout === "function") {
          logout();
        }
      });
    }

    const checkNetBtn = document.getElementById("fabCheckNetBtn");
    if (checkNetBtn && !checkNetBtn.dataset.fabBound) {
      checkNetBtn.dataset.fabBound = "true";
      checkNetBtn.addEventListener("click", async () => {
        setMenuOpen(false);
        if (!navigator.onLine) {
          if (typeof Swal !== "undefined") {
            Swal.fire({
              icon: "error",
              title: "غير متصل بالإنترنت",
              text: "الجهاز غير متصل بالشبكة حالياً.",
              confirmButtonText: "حسناً"
            });
          }
          return;
        }

        if (!/^https?:$/i.test(window.location.protocol)) {
          if (typeof Swal !== "undefined") {
            Swal.fire({
              icon: "success",
              title: "الاتصال بالإنترنت جيد",
              text: "الشبكة مفعلة حالياً.",
              confirmButtonText: "حسناً"
            });
          }
          return;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        try {
          const res = await fetch(window.location.pathname + "?netcheck=" + Date.now(), {
            method: "GET",
            cache: "no-store",
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          if (res.ok || res.type === "opaque") {
            if (typeof Swal !== "undefined") {
              Swal.fire({
                icon: "success",
                title: "الاتصال بالإنترنت جيد",
                text: "متصل بالشبكة والوصول إلى التطبيق متاح.",
                confirmButtonText: "حسناً"
              });
            }
            return;
          }
          throw new Error("Bad status");
        } catch (err) {
          clearTimeout(timeoutId);
          if (typeof Swal !== "undefined") {
            Swal.fire({
              icon: "warning",
              title: "تحذير في الاتصال",
              text: "الشبكة مفعلة ولكن الاستجابة من الخادم بطيئة أو غير مستقرة حالياً.",
              confirmButtonText: "حسناً"
            });
          }
        }
      });
    }

    if (!headerObserverAttached) {
      headerObserverAttached = true;
      const appEl = document.getElementById("appSection");
      if (appEl && typeof MutationObserver !== "undefined") {
        const observer = new MutationObserver(() => {
          relocateHeaderActionsIntoFab(menuEl);
          if (document.getElementById("fabRelocatedNotifBtn") && document.getElementById("fabNotificationsFallbackBtn")) {
            document.getElementById("fabNotificationsFallbackBtn").remove();
          }
        });
        observer.observe(appEl, { childList: true, subtree: true });
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildFabIfNeeded);
  } else {
    buildFabIfNeeded();
  }
})();
