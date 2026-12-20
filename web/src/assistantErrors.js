export function normalizeAssistantErrorDetail(detail, fallback = "The assistant could not respond. Please try again.") {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const messages = detail
      .map(item => item && typeof item === "object" && typeof item.msg === "string" ? item.msg.trim() : "")
      .filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  if (detail && typeof detail === "object" && typeof detail.msg === "string" && detail.msg.trim()) {
    return detail.msg.trim();
  }
  return fallback;
}
