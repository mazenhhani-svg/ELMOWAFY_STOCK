function toggleManualTargetField() {
  const type = document.getElementById("manualType").value;
  const targetBox = document.getElementById("manualTargetBox");
  const targetLabel = document.getElementById("manualTargetLabel");
  const targetInput = document.getElementById("manualTarget");

  if (type === "توريد") {
    targetBox.classList.add("hidden");
    targetInput.value = "";
  } else if (type === "تحويل") {
    targetBox.classList.remove("hidden");
    targetLabel.textContent = "المخزن المحول إليه";
    targetInput.placeholder = "INV002";
  } else {
    targetBox.classList.remove("hidden");
    targetLabel.textContent = "جهة الحركة";
    targetInput.placeholder = "INV014";
  }
}

document.getElementById("manualForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const btn = document.getElementById("manualSubmitBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

  try {
    const res = await callApi({
      action: "createManualMovement",
      userId: currentUser.id,
      movementType: document.getElementById("manualType").value,
      warehouseCode: document.getElementById("manualWarehouse").value,
      itemCode: document.getElementById("manualItemCode").value.trim(),
      qty: Number(document.getElementById("manualQty").value),
      target: document.getElementById("manualTarget").value.trim(),
      notes: document.getElementById("manualNotes").value.trim()
    });

    if (res.status === "success") {
      Swal.fire("", res.message, "success");
      document.getElementById("manualItemCode").value = "";
      document.getElementById("manualQty").value = "";
      document.getElementById("manualTarget").value = "";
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