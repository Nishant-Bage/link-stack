import { selectLinks, STORAGE_KEY, MAX_BACKUP_BYTES } from "./model.js";
import { request, currentTab } from "./storage.js";
import { linkCard } from "./components.js";
import { paginate } from "./pagination.js";

const $ = (id) => document.getElementById(id);
let links = [];
let removed = null;
let busy = false;
let editingId = null;
let page = 1;
let editingSnapshot = null;
let draftBaseline = "";
function draftValue() {
  return JSON.stringify(["kind", "url", "content", "title", "stack"].map(id => $(id).value));
}
function canDiscardDraft() {
  return $("add-form").hidden || draftValue() === draftBaseline ||
    confirm("Discard your unsaved changes?");
}

function notify(text, error = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", error);
}

function render() {
  const selected = $("stack-filter").value;
  const stacks = [...new Set(links.map((link) => link.stack))].sort();
  $("stack-filter").replaceChildren(
    new Option("All stacks", ""),
    ...stacks.map((stack) => new Option(stack, stack)),
  );
  $("stack-filter").value = stacks.includes(selected) ? selected : "";
  $("stack-options").replaceChildren(
    ...stacks.map((stack) => new Option(stack, stack)),
  );
  const visible = selectLinks(links, {
    search: $("search").value,
    stack: $("stack-filter").value,
    favorites: $("favorites").checked,
    kind: $("type-filter").value,
    sort: $("sort").value,
  });
  const paged = paginate(visible, page);
  page = paged.page;
  $("pagination").hidden = paged.pages === 1;
  $("page-label").textContent = `Page ${page} of ${paged.pages}`;
  $("previous-page").disabled = page === 1;
  $("next-page").disabled = page === paged.pages;
  $("links").replaceChildren(
    ...paged.items.map((link) =>
      linkCard(
        link,
        () => mutate({ type: "favorite", id: link.id }, "Favorite updated."),
        () =>
          mutate({ type: "remove", id: link.id }, "Item deleted.", () => {
            removed = link;
            $("undo").hidden = false;
          }),
        async (item) => {
          try {
            await navigator.clipboard.writeText(item.url ?? item.content);
            notify("Copied to clipboard.");
          } catch {
            notify("Could not copy. Select the content and copy it manually.", true);
          }
        },
        openEditor,
      ),
    ),
  );
  $("count").textContent = String(links.length);
  $("results-count").textContent = `${visible.length} matching items · ${links.length} total`;
  $("empty").hidden = visible.length > 0;
  $("empty").textContent = links.length
    ? "No matching items. Try another search or filter."
    : "No items yet. Save a link, note, or email.";
}

async function mutate(action, message, onSuccess) {
  if (busy) return;
  busy = true;
  $("save-item").disabled = true;
  $("cancel").disabled = true;
  document.body.setAttribute("aria-busy", "true");
  try {
    links = await request(action);
    onSuccess?.();
    render();
    notify(message);
  } catch (error) {
    notify(error.message, true);
  } finally {
    busy = false;
    $("save-item").disabled = false;
    $("cancel").disabled = false;
    document.body.removeAttribute("aria-busy");
  }
}

function updateCapture() {
  const isLink = $("kind").value === "link";
  $("url").parentElement.hidden = !isLink;
  $("url").disabled = !isLink;
  $("content-field").hidden = isLink;
  $("content").disabled = isLink;
  $("content").required = !isLink;
}
function closeEditor() {
  editingId = null;
  editingSnapshot = null;
  $("add-form").reset();
  updateCapture();
  $("add-form").hidden = true;
  $("toggle-manual").focus();
}
function openEditor(item = null) {
  if (busy || !canDiscardDraft()) return;
  editingId = item?.id ?? null;
  editingSnapshot = item ? { ...item } : null;
  $("add-form").reset();
  $("kind").value = item?.kind ?? "link";
  $("url").value = item?.url ?? "";
  $("content").value = item?.content ?? "";
  $("title").value = item?.title ?? "";
  $("stack").value = item?.stack ?? ($("stack-filter").value || "Inbox");
  $("form-heading").textContent = item ? "Edit item" : "Add an item";
  $("save-item").textContent = item ? "Save changes" : "Save item";
  updateCapture();
  draftBaseline = draftValue();
  $("add-form").hidden = false;
  $("title").focus();
}
$("kind").addEventListener("change", updateCapture);
$("toggle-manual").addEventListener("click", () => openEditor());
$("cancel").addEventListener("click", () => {
  if (!busy && canDiscardDraft()) closeEditor();
});
$("save-current").addEventListener("click", async () => {
  try {
    const tab = await currentTab();
    await mutate(
      {
        type: "add",
        input: { ...tab, stack: $("stack-filter").value || "Inbox" },
      },
      "Current tab saved. You can close it now.",
    );
  } catch (error) {
    notify(error.message, true);
  }
});
$("add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void mutate(
    {
      type: editingId ? "edit" : "add",
      id: editingId,
      expected: editingSnapshot,
      input: {
        kind: $("kind").value,
        content: $("content").value,
        url: $("url").value,
        title: $("title").value,
        stack: $("stack").value,
      },
    },
    "Item saved.",
    closeEditor,
  );
});
$("undo").addEventListener("click", () => {
  if (removed)
    void mutate({ type: "restore", link: removed }, "Item restored.", () => {
      removed = null;
      $("undo").hidden = true;
    });
});
for (const id of ["search", "stack-filter", "favorites", "type-filter", "sort"])
  $(id).addEventListener("input", () => { page = 1; render(); });
$("previous-page").addEventListener("click", () => { page--; render(); });
$("next-page").addEventListener("click", () => { page++; render(); });
$("reset-filters").addEventListener("click", () => {
  for (const id of ["search", "stack-filter", "type-filter"]) $(id).value = "";
  $("favorites").checked = false;
  $("sort").value = "newest";
  page = 1;
  render();
});
$("expand").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("index.html?view=library") }),
);
if (new URLSearchParams(location.search).get("view") === "library") {
    document.documentElement.classList.add("full-library");
  document.body.classList.add("full-library");
  $("expand").hidden = true;
  $("save-current").hidden = true;
  $("toggle-manual").textContent = "＋ Add an item";
}
$("export").addEventListener("click", async () => {
  try {
    const latest = await request({ type: "read" });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 2, links: latest }, null, 2)], {
        type: "application/json",
      }),
    );
    const download = document.createElement("a");
    download.href = url;
    download.download = `link-stack-${new Date().toISOString().slice(0, 10)}.json`;
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Backup exported. Keep it somewhere safe.");
  } catch (error) {
    notify(error.message, true);
  }
});
$("import").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async () => {
  const file = $("import-file").files[0];
  if (!file) return;
  try {
    if (file.size > MAX_BACKUP_BYTES)
      throw new Error("Backup is too large. Choose a file smaller than 128 MB.");
    const backup = JSON.parse(await file.text());
    await mutate(
      { type: "import", backup },
      "Backup merged. Existing items were kept; duplicates were skipped.",
    );
  } catch (error) {
    notify(`Could not restore backup: ${error.message}`, true);
  } finally {
    $("import-file").value = "";
  }
});
async function load() {
  try {
    links = await request({ type: "read" });
    render();
  } catch (error) {
    notify(error.message, true);
  }
}
globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) void load();
});
void load();
