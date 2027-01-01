async function requestPremium() {
  if (!tg?.initData) {
    alert("Open this app from the Telegram bot.");
    return;
  }

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "premium-request",
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "Request failed");
    }

    alert(result.message || "Premium request submitted.");
  } catch (error) {
    alert(error.message || "Premium request failed.");
  }
}

async function download(id) {
  if (!tg?.initData) {
    alert("Open this app from the Telegram bot.");
    return;
  }

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "download",
        id,
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (response.status === 403) {
      alert("Premium subscription required. Contact Admin.");
      return;
    }

    if (!response.ok || !result.ok || !result.downloadUrl) {
      throw new Error(result.error || "Download failed");
    }

    window.location.href = result.downloadUrl;

  } catch (error) {
    alert(error.message || "Download failed.");
  }
}
