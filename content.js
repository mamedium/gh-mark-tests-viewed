// Edit this to change what counts as a test file.
const TEST_FILE =
  /(^|\/)(__tests__|__mocks__|__snapshots__|tests?|e2e|fixtures?)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.snap$/i;

const PR_PAGE = /^\/[^/]+\/[^/]+\/pull\/\d+\/(changes|files)/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanPath = (s) => (s || "").replace(/[‎‏]/g, "").trim();

// One click keeps going until the whole page is done, but never longer than this.
const TIME_LIMIT_MS = 60000;

const NEW_UI_FILE = 'div[id^="diff-"]';
const NEW_UI_TOGGLE = 'button[aria-label="Viewed"],button[aria-label="Not Viewed"]';
const isNewUiFile = (d) => /^diff-[0-9a-f]{64}$/.test(d.id);

// Every file on the page that has its "viewed" toggle rendered.
// toggle() and isViewed() look the file up again on each call, because GitHub
// re-renders a file after a click and an old element never changes.
function files() {
  // New "changes" page: one div#diff-<sha256> per file, a button labelled "Viewed" / "Not Viewed".
  const newUi = [...document.querySelectorAll(NEW_UI_FILE)].filter(isNewUiFile).map((d) => {
    const toggle = () => document.getElementById(d.id)?.querySelector(NEW_UI_TOGGLE);
    return {
      path: cleanPath(d.querySelector("h3 code")?.textContent),
      toggle,
      isViewed: () => toggle()?.getAttribute("aria-label") === "Viewed",
    };
  });
  // Classic "files" page: .file[data-tagsearch-path] with a reviewed checkbox.
  const classic = [...document.querySelectorAll(".file[data-tagsearch-path]")].map((f) => {
    const path = f.getAttribute("data-tagsearch-path");
    const toggle = () =>
      document
        .querySelector(`.file[data-tagsearch-path="${CSS.escape(path)}"]`)
        ?.querySelector("input.js-reviewed-checkbox");
    return { path, toggle, isViewed: () => !!toggle()?.checked };
  });
  return [...newUi, ...classic].filter((f) => f.toggle());
}

// Files GitHub has drawn a header for but not hydrated yet (no toggle). Long PRs
// fill these in late, so one quick pass used to miss them.
const unrendered = () =>
  [...document.querySelectorAll(NEW_UI_FILE)].filter(
    (d) => isNewUiFile(d) && d.querySelector("h3 code") && !d.querySelector(NEW_UI_TOGGLE),
  );

const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 2;

// Clicks the toggle of every file `pick` selects until it is `viewed`, in passes:
// after each pass it brings in files that were not rendered yet (scrolls to them,
// then to the bottom of the page) and looks again. It stops when a pass finds
// nothing left and the whole page has been reached, or at TIME_LIMIT_MS.
// Clicks one file at a time and waits for GitHub to save it, or it drops some.
async function setViewed(pick, viewed, button, verb) {
  const start = Date.now();
  const timeLeft = () => Date.now() - start < TIME_LIMIT_MS;
  const startY = scrollY;
  const changed = [];
  const tries = new Map(); // path -> clicks, so a file that never flips cannot loop forever
  const visited = new Set(); // unrendered files already scrolled to
  let pass = 0;
  try {
    while (timeLeft()) {
      const targets = files().filter(
        (f) => pick(f) && f.isViewed() !== viewed && (tries.get(f.path) || 0) < 3,
      );
      if (targets.length) {
        pass++;
        for (const [i, f] of targets.entries()) {
          if (!timeLeft()) break;
          setLabel(button, `${verb} ${changed.length + 1}/${changed.length + targets.length - i}, pass ${pass}...`);
          tries.set(f.path, (tries.get(f.path) || 0) + 1);
          f.toggle()?.click();
          for (let n = 0; n < 30 && f.isViewed() !== viewed; n++) await sleep(100);
          if (f.isViewed() === viewed) changed.push(f.path);
        }
        continue; // clicks collapse files, which can render more: look again
      }
      const next = unrendered().find((d) => !visited.has(d.id));
      if (next) {
        visited.add(next.id);
        setLabel(button, `Loading files, pass ${pass + 1}...`);
        next.scrollIntoView({ block: "center" });
        for (let n = 0; n < 20 && !next.querySelector(NEW_UI_TOGGLE); n++) await sleep(100);
        continue;
      }
      if (atBottom()) break;
      setLabel(button, `Loading files, pass ${pass + 1}...`);
      scrollTo(0, document.documentElement.scrollHeight);
      await sleep(800);
    }
  } finally {
    scrollTo(0, startY);
  }
  return { changed: [...new Set(changed)], timedOut: !timeLeft() };
}

const timeNote = (r) => (r.timedOut ? " (stopped at 60s, click again)" : "");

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
    const r = await setViewed((f) => TEST_FILE.test(f.path), true, ui?.mark, "Marking");
    if (!r.changed.length && !r.timedOut) return "No unviewed test files";
    saveMarked([...new Set([...loadMarked(), ...r.changed])]);
    return `Marked ${r.changed.length} test files${timeNote(r)}`;
  });

const undoTests = () =>
  run(ui?.undo, async () => {
    const marked = new Set(loadMarked());
    if (!marked.size) return "Nothing to undo";
    const r = await setViewed((f) => marked.has(f.path), false, ui?.undo, "Undoing");
    if (!r.timedOut) {
      // Anything still listed was unviewed by hand or left the PR.
      saveMarked([]);
      return r.changed.length ? `Unviewed ${r.changed.length} test files` : "Nothing to undo";
    }
    saveMarked([...marked].filter((p) => !r.changed.includes(p)));
    return `Unviewed ${r.changed.length} test files${timeNote(r)}`;
  });

const unviewAll = () =>
  run(ui?.reset, async () => {
    const r = await setViewed(() => true, false, ui?.reset, "Unviewing");
    if (!r.changed.length && !r.timedOut) return "Nothing is viewed";
    saveMarked([]);
    return `Unviewed ${r.changed.length} files${timeNote(r)}`;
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
