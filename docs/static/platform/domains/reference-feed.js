// Read-only UI adapter. It delegates all feed operations to the pre-existing Reference Feed runtime.
export function createReferenceFeedAdapter(documentRef = document) {
  return {
    activate() {
      const control = documentRef.querySelector('[data-source="elite"]');
      if (control && !control.classList.contains("active")) control.click();
      return { domain: "reference-feed", mode: "legacy-isolated" };
    },
    snapshot() {
      return {
        category: documentRef.getElementById("crumbCategory")?.textContent || "Selected category",
        picks: documentRef.getElementById("pickCount")?.textContent || "—",
        fixtures: documentRef.getElementById("fixtureCount")?.textContent || "—",
        wins: documentRef.getElementById("winsCount")?.textContent || "—",
        losses: documentRef.getElementById("lossesCount")?.textContent || "—",
        hitRate: documentRef.getElementById("hitRateCount")?.textContent || "—",
        status: documentRef.getElementById("feedStatus")?.textContent || "Unknown"
      };
    }
  };
}
