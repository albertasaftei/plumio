import DOMPurify from "dompurify";
import { marked } from "marked";
import { loadOfflineDocument, offlineSessionKey } from "../../frontend/src/lib/offlineDocuments";
import "./offline-reader.css";

const unavailable = document.getElementById("unavailable")!;
const article = document.getElementById("saved-document")!;
const main = document.querySelector("main")!;
let expiryTimer: ReturnType<typeof setTimeout>;

function hideSnapshot() {
  clearTimeout(expiryTimer);
  article.replaceChildren();
  article.hidden = true;
  unavailable.hidden = false;
  document.title = "Plumio is offline";
}

async function showSnapshot() {
  main.setAttribute("aria-busy", "true");
  try {
    if (!location.pathname.startsWith("/file/")) return;
    const path = decodeURIComponent(location.pathname.slice("/file".length));
    const token = localStorage.getItem(offlineSessionKey);
    if (!token) return;
    const snapshot = await loadOfflineDocument(token, path);
    if (!snapshot) return;

    const html = marked.parse(snapshot.content, { async: false });
    const fragment = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [
        "p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code",
        "em", "strong", "del", "mark", "br", "hr", "a", "ul", "ol", "li",
        "table", "thead", "tbody", "tr", "th", "td",
      ],
      ALLOWED_ATTR: ["href", "title", "start", "align"],
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      RETURN_DOM_FRAGMENT: true,
    });
    for (const link of fragment?.querySelectorAll("a[href]") ?? []) {
      const href = link.getAttribute("href")!;
      if (href.startsWith("/") && !href.startsWith("//") && !href.includes("\\") &&
        /\.md$/i.test(href) && !href.startsWith("/file/") && !href.startsWith("/api/")) {
        link.setAttribute("href", "/file" + href);
      }
    }

    if (localStorage.getItem(offlineSessionKey) !== token || snapshot.expiresAt <= Date.now()) return;
    article.replaceChildren(fragment ?? document.createTextNode(snapshot.content));
    document.title = `${path.split("/").pop()} · Plumio Offline`;
    unavailable.hidden = true;
    article.hidden = false;
    expiryTimer = setTimeout(hideSnapshot, snapshot.expiresAt - Date.now());
  } catch {
    // Keep the reconnect page available if the snapshot cannot be rendered.
  } finally {
    main.removeAttribute("aria-busy");
  }
}

document.getElementById("retry")!.addEventListener("click", () => location.reload());
window.addEventListener("storage", (event) => {
  if (event.key === offlineSessionKey || event.key === null) hideSnapshot();
});
window.addEventListener("pagehide", hideSnapshot);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) void showSnapshot();
});
void showSnapshot();
