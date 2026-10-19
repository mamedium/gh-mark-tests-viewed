// Edit this to change what counts as a test file.
const TEST_FILE =
  /(^|\/)(__tests__|__mocks__|__snapshots__|tests?|e2e|fixtures?)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.snap$/i;

const PR_PAGE = /^\/[^/]+\/[^/]+\/pull\/\d+\/(changes|files)/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanPath = (s) => (s || "").replace(/[‎‏]/g, "").trim();

// Every file on the page, with its path and its "viewed" toggle.
// Queries re-run on each call because GitHub may re-render the toggle after a click.
function files() {
  // New "changes" page: one div#diff-<sha256> per file, a button labelled "Viewed" / "Not Viewed".
  const newUi = [...document.querySelectorAll('div[id^="diff-"]')]
    .filter((d) => /^diff-[0-9a-f]{64}$/.test(d.id))
    .map((d) => ({
      path: cleanPath(d.querySelector("h3 code")?.textContent),
      toggle: () => d.querySelector('button[aria-label="Viewed"],button[aria-label="Not Viewed"]'),
      isViewed: () => !!d.querySelector('button[aria-label="Viewed"]'),
    }));
  // Classic "files" page: .file[data-tagsearch-path] with a reviewed checkbox.
  const classic = [...document.querySelectorAll(".file[data-tagsearch-path]")].map((f) => ({
    path: f.getAttribute("data-tagsearch-path"),
    toggle: () => f.querySelector("input.js-reviewed-checkbox"),
    isViewed: () => !!f.querySelector("input.js-reviewed-checkbox:checked"),
  }));
  return [...newUi, ...classic].filter((f) => f.toggle());
}

// Clicks each file's toggle one at a time and waits for GitHub to save it,
// or it drops some. Returns the paths that actually changed.
async function setViewed(targets, viewed, button, verb) {
  const changed = [];
  for (const f of targets) {
    f.toggle()?.click();
    for (let i = 0; i < 30 && f.isViewed() !== viewed; i++) await sleep(100);
    if (f.isViewed() === viewed) changed.push(f.path);
    setLabel(button, `${verb} ${changed.length}/${targets.length}...`);
  }
  return changed;
}

// Paths this extension marked, per PR, so Undo touches only those.
const storeKey = () => `gh-mark-tests-viewed:${location.pathname.match(/^\/[^/]+\/[^/]+\/pull\/\d+/)?.[0]}`;
function loadMarked() {
  try {
    return JSON.parse(localStorage.getItem(storeKey()) || "[]");
  } catch {
    return [];
  }
}
function saveMarked(paths) {
  try {
    if (paths.length) localStorage.setItem(storeKey(), JSON.stringify(paths));
    else localStorage.removeItem(storeKey());
  } catch {}
}

let running = false;

async function run(button, fn) {
  if (running) return;
  running = true;
  try {
    setLabel(button, await fn());
  } finally {
    running = false;
    setTimeout(() => setLabel(button), 3000);
  }
}

const markTests = () =>
  run(ui?.mark, async () => {
    const targets = files().filter((f) => TEST_FILE.test(f.path) && !f.isViewed());
    if (!targets.length) return "No unviewed test files";
    const changed = await setViewed(targets, true, ui?.mark, "Marking");
    saveMarked([...new Set([...loadMarked(), ...changed])]);
    return `Marked ${changed.length} test files`;
  });

const undoTests = () =>
  run(ui?.undo, async () => {
    const marked = new Set(loadMarked());
    const targets = files().filter((f) => marked.has(f.path) && f.isViewed());
    if (!targets.length) {
      saveMarked([]);
      return "Nothing to undo";
    }
    const changed = await setViewed(targets, false, ui?.undo, "Undoing");
    saveMarked([...marked].filter((p) => !changed.includes(p)));
    return `Unviewed ${changed.length} test files`;
  });

const unviewAll = () =>
  run(ui?.reset, async () => {
    const targets = files().filter((f) => f.isViewed());
    if (!targets.length) return "Nothing is viewed";
    const changed = await setViewed(targets, false, ui?.reset, "Unviewing");
    saveMarked([]);
    return `Unviewed ${changed.length} files`;
  });

// --- On-page buttons, bottom right ---

const LABELS = { mark: "Mark tests viewed", undo: "Undo", reset: "Unview all" };
let ui;

function setLabel(button, text) {
  if (button) button.textContent = text ?? LABELS[button.dataset.key];
}

function makeButton(key, title, color, onClick) {
  const b = document.createElement("button");
  b.dataset.key = key;
  b.textContent = LABELS[key];
  b.title = title;
  Object.assign(b.style, {
    padding: "6px 12px",
    font: "600 12px -apple-system, sans-serif",
    color: "#fff",
    background: color,
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
  });
  b.addEventListener("click", onClick);
  return b;
}

let resetArmed = false;
function onResetClick() {
  if (running) return;
  // Two clicks, so one stray click cannot wipe your review progress.
  if (!resetArmed) {
    resetArmed = true;
    setLabel(ui.reset, "Click again to unview ALL");
    setTimeout(() => {
      resetArmed = false;
      if (!running) setLabel(ui.reset);
    }, 3000);
    return;
  }
  resetArmed = false;
  unviewAll();
}

function syncButtons() {
  const onPr = PR_PAGE.test(location.pathname);
  if (onPr && !ui) {
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed",
      bottom: "16px",
      right: "16px",
      zIndex: 2147483647,
      display: "flex",
      gap: "6px",
      filter: "drop-shadow(0 2px 6px rgba(0,0,0,.3))",
    });
    ui = {
      box,
      mark: makeButton("mark", "Alt+Shift+T", "#1f6feb", markTests),
      undo: makeButton("undo", "Unview the test files this button marked (Alt+Shift+U)", "#57606a", undoTests),
      reset: makeButton("reset", "Unview every file in this PR", "#cf222e", onResetClick),
    };
    box.append(ui.mark, ui.undo, ui.reset);
    document.body.appendChild(box);
  } else if (!onPr && ui) {
    ui.box.remove();
    ui = undefined;
  }
}

// GitHub navigates without page loads, so re-check the URL.
setInterval(syncButtons, 1000);
syncButtons();

chrome.runtime.onMessage.addListener((msg) => {
  if (!PR_PAGE.test(location.pathname)) return;
  if (msg?.type === "mark-tests-viewed") markTests();
  if (msg?.type === "undo-tests-viewed") undoTests();
  if (msg?.type === "unview-all") unviewAll();
});
