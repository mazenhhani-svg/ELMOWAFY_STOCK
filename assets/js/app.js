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