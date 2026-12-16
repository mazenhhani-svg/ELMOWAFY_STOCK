let html5QrCode = null;

async function toggleModalCamera() {
  const camDiv = document.getElementById("cameraReader");
  if (html5QrCode) {
    await stopCamera();
    return;
  }

  camDiv.classList.remove("hidden");
  html5QrCode = new Html5Qrcode("cameraReader");

  try {
    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 140 } },
      (decodedText) => {
        document.getElementById("scannedCodeInput").value = decodedText.trim();
        stopCamera();
        submitScanConfirmation();
      },
      () => {}
    );
  } catch (err) {
    camDiv.classList.add("hidden");
    html5QrCode = null;
  }
}

async function startCameraScanner() {
  await Swal.fire({
    html: `<div id="quickCam" style="width:100%;min-height:220px;"></div>`,
    showCancelButton: true,
    confirmButtonText: "إغلاق",
    didOpen: async () => {
      html5QrCode = new Html5Qrcode("quickCam");
      try {
        await html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 140 } },
          async (decodedText) => {
            document.getElementById("stockQueryInput").value = decodedText.trim();
            await stopCamera();
            Swal.close();
            searchStock();
          },
          () => {}
        );
      } catch (e) {}
    },
    willClose: () => {
      stopCamera();
    }
  });
}

async function stopCamera() {
  if (html5QrCode) {
    try {
      await html5QrCode.stop();
      await html5QrCode.clear();
    } catch (e) {}
    html5QrCode = null;
  }

  const camDiv = document.getElementById("cameraReader");
  if (camDiv) camDiv.classList.add("hidden");
}