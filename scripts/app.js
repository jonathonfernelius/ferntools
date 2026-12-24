/*
 * Ferntools keeps a project in memory and serializes it as one JSON-based
 * .ferntools file. No project data is sent to a server.
 */

const DEFAULT_LISTS = [
  { id: createId(), name: "To do", cards: [] },
  { id: createId(), name: "In progress", cards: [] },
  { id: createId(), name: "Done", cards: [] },
];

// Browser storage is only used for appearance and recent-file shortcuts; project contents stay in project files.
const RECENT_FILES_KEY = "ferntools.recent-files.v1";
const RECENT_HANDLES_DB = "ferntools-recent-handles";
const APPEARANCE_KEY = "ferntools.appearance.v1";

// One in-memory state object keeps the board, editor, menus, and file actions in sync.
const appState = {
  project: null,
  fileHandle: null,
  currentFileName: "",
  isDirty: false,
  activeDialogListId: null,
  activeCard: null,
  pendingDeleteListId: null,
  draggedCardId: null,
  draggedListId: null,
  toastTimer: null,
  installPrompt: null,
  formatOverrides: {},
  lastEditorSelection: null,
  savedLinkRange: null,
  recentDbPromise: null,
  appearanceMode: "light",
  projectScrollY: 0,
  boardScrollLeft: 0,
  projectFocusedElement: null,
  projectSelectionRange: null,
};

// Cache the page controls once so event handlers can refer to their purpose by name.
const elements = {
  welcome: document.querySelector("#welcome-screen"),
  projectScreen: document.querySelector("#project-screen"),
  createProjectButton: document.querySelector("#create-project-button"),
  openProjectButton: document.querySelector("#open-project-button"),
  installAppButton: document.querySelector("#install-app-button"),
  installHelp: document.querySelector("#install-help"),
  homeButton: document.querySelector("#home-button"),
  projectName: document.querySelector("#project-name"),
  saveStatus: document.querySelector("#save-status"),
  saveProjectButton: document.querySelector("#save-project-button"),
  saveAsButton: document.querySelector("#save-as-button"),
  closeProjectButton: document.querySelector("#close-project-button"),
  returnToProjectButton: document.querySelector("#return-to-project-button"),
  settingsButton: document.querySelector("#settings-button"),
  settingsPanel: document.querySelector("#settings-panel"),
  recentProjectsPanel: document.querySelector("#recent-projects-panel"),
  fileInput: document.querySelector("#project-file-input"),
  board: document.querySelector("#board"),
  boardView: document.querySelector("#board-view"),
  notesView: document.querySelector("#notes-view"),
  notesEditor: document.querySelector("#notes-editor"),
  insertLinkButton: document.querySelector("#insert-link-button"),
  linkDialog: document.querySelector("#link-dialog"),
  linkForm: document.querySelector("#link-form"),
  linkTextInput: document.querySelector("#link-text-input"),
  linkUrlInput: document.querySelector("#link-url-input"),
  listDialog: document.querySelector("#list-dialog"),
  listForm: document.querySelector("#list-form"),
  listDialogTitle: document.querySelector("#list-dialog-title"),
  listNameInput: document.querySelector("#list-name-input"),
  saveListButton: document.querySelector("#save-list-button"),
  cardDialog: document.querySelector("#card-dialog"),
  cardForm: document.querySelector("#card-form"),
  cardDialogTitle: document.querySelector("#card-dialog-title"),
  cardTitleInput: document.querySelector("#card-title-input"),
  cardListSelect: document.querySelector("#card-list-select"),
  cardDescriptionInput: document.querySelector("#card-description-input"),
  cardEffortInput: document.querySelector("#card-effort-input"),
  saveCardButton: document.querySelector("#save-card-button"),
  deleteCardButton: document.querySelector("#delete-card-button"),
  confirmDialog: document.querySelector("#confirm-dialog"),
  confirmForm: document.querySelector("#confirm-form"),
  confirmTitle: document.querySelector("#confirm-title"),
  confirmCopy: document.querySelector("#confirm-copy"),
  confirmDeleteButton: document.querySelector("#confirm-delete-button"),
  toast: document.querySelector("#toast"),
  recentFilesList: document.querySelector("#recent-files-list"),
  recentFilesEmpty: document.querySelector("#recent-files-empty"),
};

function createId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `item-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// A project file is plain JSON with lists, cards, and notes in one object.
function createProject(name = "Untitled project") {
  return {
    format: "ferntools-project",
    version: 1,
    name,
    lists: DEFAULT_LISTS.map((list) => ({ ...list, cards: [] })),
    notes: "",
  };
}

// Load project data into the screen and rebuild UI that depends on its contents.
function switchToProject(project, options = {}) {
  appState.project = project;
  appState.fileHandle = options.fileHandle ?? null;
  appState.currentFileName = options.fileName ?? "";
  appState.isDirty = options.isDirty ?? false;

  elements.welcome.classList.add("is-hidden");
  elements.projectScreen.classList.remove("is-hidden");
  updateProjectMenuVisibility();
  elements.projectName.value = project.name;
  elements.notesEditor.innerHTML = project.notes || "";
  updateSaveStatus();
  renderBoard();
  selectTab("board");
}

// Opening the start screen preserves the current project position and text selection for Back.
function showWelcomeScreen() {
  if (appState.project && !elements.projectScreen.classList.contains("is-hidden")) {
    appState.projectScrollY = window.scrollY;
    appState.boardScrollLeft = elements.board.scrollLeft;
    appState.projectFocusedElement = document.activeElement;
    const selection = window.getSelection();
    appState.projectSelectionRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  }
  elements.projectScreen.classList.add("is-hidden");
  elements.welcome.classList.remove("is-hidden");
  showHomePanel("recent");
  updateProjectMenuVisibility();
}

function returnToProject() {
  if (!appState.project) return;
  elements.welcome.classList.add("is-hidden");
  elements.projectScreen.classList.remove("is-hidden");
  requestAnimationFrame(() => {
    window.scrollTo(0, appState.projectScrollY);
    elements.board.scrollLeft = appState.boardScrollLeft;
    if (appState.projectFocusedElement?.isConnected && elements.projectScreen.contains(appState.projectFocusedElement)) {
      appState.projectFocusedElement.focus({ preventScroll: true });
    }
    if (appState.projectSelectionRange && elements.notesEditor.contains(appState.projectSelectionRange.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(appState.projectSelectionRange);
    }
  });
}

// File actions and the back arrow only appear when a project is currently open.
function updateProjectMenuVisibility() {
  const hasProject = Boolean(appState.project);
  document.querySelectorAll(".project-menu-group, .project-menu-action").forEach((button) => button.classList.toggle("is-hidden", !hasProject));
  elements.returnToProjectButton.classList.toggle("is-hidden", !hasProject);
}

function showHomePanel(panelName) {
  const showSettings = panelName === "settings";
  elements.recentProjectsPanel.classList.toggle("is-hidden", showSettings);
  elements.settingsPanel.classList.toggle("is-hidden", !showSettings);
  elements.settingsButton.setAttribute("aria-pressed", String(showSettings));
}

// Apply the chosen theme immediately; persist only changes made through Settings.
function applyAppearance(mode, persist = true) {
  const appearance = ["system", "light", "dark"].includes(mode) ? mode : "system";
  appState.appearanceMode = appearance;
  const systemIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = appearance === "system"
    ? (systemIsDark ? "dark" : "light")
    : appearance;
  document.querySelectorAll('input[name="appearance"]').forEach((input) => {
    input.checked = input.value === appearance;
  });
  if (persist) {
    try {
      localStorage.setItem(APPEARANCE_KEY, appearance);
    } catch (error) {
      console.warn("Could not save appearance preference:", error);
    }
  }
}

function setupAppearance() {
  let appearance = "light";
  try {
    appearance = localStorage.getItem(APPEARANCE_KEY) ?? "light";
  } catch {
    // Use the light appearance when local storage is unavailable.
  }
  applyAppearance(appearance, false);
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const updateForSystemTheme = () => {
    if (appState.appearanceMode === "system") applyAppearance("system", false);
  };
  if (systemTheme.addEventListener) systemTheme.addEventListener("change", updateForSystemTheme);
  else systemTheme.addListener(updateForSystemTheme);
}

// Closing a project clears it from memory after warning about unsaved edits.
function goHome() {
  if (appState.isDirty && !window.confirm("You have unsaved changes. Leave this project without saving?")) {
    return;
  }

  appState.project = null;
  appState.fileHandle = null;
  appState.currentFileName = "";
  appState.isDirty = false;
  showWelcomeScreen();
}

function markDirty() {
  appState.isDirty = true;
  updateSaveStatus();
}

function updateSaveStatus() {
  const status = elements.saveStatus;
  status.textContent = appState.isDirty ? "Unsaved changes" : "Saved";
  status.classList.toggle("is-dirty", appState.isDirty);
  const saveLabel = elements.saveProjectButton.querySelector("span");
  if (saveLabel) saveLabel.textContent = "Save";
}

function selectTab(tabName) {
  const showBoard = tabName === "board";
  elements.boardView.classList.toggle("is-hidden", !showBoard);
  elements.notesView.classList.toggle("is-hidden", showBoard);

  document.querySelectorAll(".tab-button").forEach((button) => {
    const isActive = button.dataset.tab === tabName;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

// Rebuild columns from project data after each board change to keep counts and cards accurate.
function renderBoard() {
  if (!appState.project) return;

  elements.board.replaceChildren();

  if (appState.project.lists.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "board-empty";
    emptyState.innerHTML = "<strong>A fresh board</strong><span>Add a list to start organizing your project.</span>";
    elements.board.append(emptyState);
  }

  appState.project.lists.forEach((list) => {
    elements.board.append(createListElement(list));
  });

  const addListCard = document.createElement("button");
  addListCard.type = "button";
  addListCard.className = "add-column-card";
  addListCard.id = "add-list-button";
  addListCard.innerHTML = "<span aria-hidden=\"true\">＋</span> Add another list";
  addListCard.addEventListener("click", () => openListDialog());
  elements.board.append(addListCard);
}

// Each list owns its menu, drag targets, cards, and add-card control.
function createListElement(list) {
  const column = document.createElement("section");
  column.className = "board-column";
  column.dataset.listId = list.id;
  column.setAttribute("aria-label", `${list.name} list`);

  const header = document.createElement("header");
  header.className = "column-header";
  header.innerHTML = `
    <div class="column-heading-group">
      <h2 class="column-title" title="${escapeHtml(list.name)}">${escapeHtml(list.name)}</h2>
      <span class="column-card-count ${list.cards.length ? "" : "is-empty"}" title="${list.cards.length} ${list.cards.length === 1 ? "card" : "cards"}" aria-label="${list.cards.length} ${list.cards.length === 1 ? "card" : "cards"}">${list.cards.length}</span>
    </div>
    <div class="column-actions">
      <button class="small-icon-button column-drag-handle" type="button" draggable="true" title="Drag to reorder list" aria-label="Drag to reorder ${escapeHtml(list.name)} list">⠿</button>
      <div class="list-menu-wrap">
        <button class="small-icon-button list-menu-toggle" type="button" aria-haspopup="true" aria-expanded="false" aria-label="${escapeHtml(list.name)} list options" title="List options">···</button>
        <div class="list-menu-dropdown is-hidden" role="menu">
          <button class="rename-list-button" type="button" role="menuitem">Rename list</button>
          <button class="delete-list-button" type="button" role="menuitem">Delete list</button>
        </div>
      </div>
    </div>`;

  const cardList = document.createElement("div");
  cardList.className = "card-list";
  cardList.dataset.listId = list.id;
  cardList.setAttribute("aria-label", `${list.name} cards`);

  list.cards.forEach((card) => cardList.append(createCardElement(card, list.id)));

  if (list.cards.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-column-message";
    emptyMessage.textContent = "Drop a card here or add one below.";
    cardList.append(emptyMessage);
  }

  const addCardButton = document.createElement("button");
  addCardButton.type = "button";
  addCardButton.className = "add-card-button";
  addCardButton.innerHTML = "<span aria-hidden=\"true\">＋</span> Add a card";
  addCardButton.addEventListener("click", () => openCardDialog(list.id));

  const listMenuToggle = header.querySelector(".list-menu-toggle");
  const listMenu = header.querySelector(".list-menu-dropdown");
  listMenuToggle.addEventListener("click", () => {
    const willOpen = listMenu.classList.contains("is-hidden");
    document.querySelectorAll(".list-menu-dropdown").forEach((menu) => menu.classList.add("is-hidden"));
    document.querySelectorAll(".list-menu-toggle").forEach((button) => button.setAttribute("aria-expanded", "false"));
    listMenu.classList.toggle("is-hidden", !willOpen);
    listMenuToggle.setAttribute("aria-expanded", String(willOpen));
  });
  header.querySelector(".rename-list-button").addEventListener("click", () => {
    listMenu.classList.add("is-hidden");
    openListDialog(list.id);
  });
  header.querySelector(".delete-list-button").addEventListener("click", () => {
    listMenu.classList.add("is-hidden");
    askToDeleteList(list.id);
  });
  header.querySelector(".column-drag-handle").addEventListener("dragstart", (event) => {
    appState.draggedListId = list.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", list.id);
  });
  header.querySelector(".column-drag-handle").addEventListener("dragend", () => {
    appState.draggedListId = null;
    clearDropTargets();
  });

  column.addEventListener("dragover", handleColumnDragOver);
  column.addEventListener("dragleave", handleColumnDragLeave);
  column.addEventListener("drop", (event) => handleColumnDrop(event, list.id));
  cardList.addEventListener("dragover", handleCardListDragOver);
  cardList.addEventListener("drop", (event) => handleCardDrop(event, list.id, null));

  column.append(header, cardList, addCardButton);
  return column;
}

// Card text is escaped before insertion because project files can be opened from disk.
function createCardElement(card, listId) {
  const cardElement = document.createElement("article");
  cardElement.className = "task-card";
  cardElement.draggable = true;
  cardElement.dataset.cardId = card.id;
  cardElement.dataset.listId = listId;
  cardElement.setAttribute("aria-label", `${card.title}${card.effort !== "" ? `, effort ${card.effort}` : ""}`);

  const description = card.description
    ? `<p class="task-card-description">${escapeHtml(card.description)}</p>`
    : "";
  const effort = card.effort !== "" && card.effort !== null && card.effort !== undefined
    ? `<span class="effort-badge" title="Estimated effort">${escapeHtml(card.effort)}</span>`
    : "";

  cardElement.innerHTML = `
    <div class="task-card-main">
      <h3 class="task-card-title">${escapeHtml(card.title)}</h3>
      ${description}
    </div>
    ${effort}`;

  cardElement.addEventListener("click", () => openCardDialog(listId, card.id));
  cardElement.addEventListener("dragstart", (event) => {
    appState.draggedCardId = card.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", card.id);
    requestAnimationFrame(() => cardElement.classList.add("is-dragging"));
  });
  cardElement.addEventListener("dragend", () => {
    appState.draggedCardId = null;
    clearDropTargets();
  });
  cardElement.addEventListener("dragover", (event) => {
    if (!appState.draggedCardId || appState.draggedCardId === card.id) return;
    event.preventDefault();
    cardElement.classList.add("is-drop-target");
  });
  cardElement.addEventListener("dragleave", () => cardElement.classList.remove("is-drop-target"));
  cardElement.addEventListener("drop", (event) => {
    event.stopPropagation();
    handleCardDrop(event, listId, card.id);
  });

  return cardElement;
}

// Dialog forms handle both adding and editing; the active ID decides which action to apply.
function openListDialog(listId = null) {
  appState.activeDialogListId = listId;
  const list = listId ? findList(listId) : null;
  elements.listDialogTitle.textContent = list ? "Rename list" : "Add a list";
  elements.saveListButton.textContent = list ? "Save name" : "Add list";
  elements.listNameInput.value = list?.name ?? "";
  elements.listDialog.showModal();
  elements.listNameInput.focus();
}

function openCardDialog(listId, cardId = null) {
  const list = findList(listId);
  if (!list) return;

  const card = cardId ? list.cards.find((item) => item.id === cardId) : null;
  appState.activeCard = { listId, cardId: card?.id ?? null };
  elements.cardDialogTitle.textContent = card ? "Edit card" : "Add a card";
  elements.saveCardButton.textContent = card ? "Save changes" : "Add card";
  elements.deleteCardButton.classList.toggle("is-hidden", !card);
  elements.cardTitleInput.value = card?.title ?? "";
  elements.cardListSelect.replaceChildren();
  appState.project.lists.forEach((projectList) => {
    const option = document.createElement("option");
    option.value = projectList.id;
    option.textContent = projectList.name;
    option.selected = projectList.id === listId;
    elements.cardListSelect.append(option);
  });
  elements.cardDescriptionInput.value = card?.description ?? "";
  elements.cardEffortInput.value = card?.effort ?? "";
  elements.cardDialog.showModal();
  elements.cardTitleInput.focus();
}

function askToDeleteList(listId) {
  const list = findList(listId);
  if (!list) return;

  appState.pendingDeleteListId = listId;
  elements.confirmTitle.textContent = `Delete “${list.name}”?`;
  elements.confirmCopy.textContent = list.cards.length
    ? `This will permanently delete this list and all ${list.cards.length} ${list.cards.length === 1 ? "card" : "cards"} inside it.`
    : "This will permanently delete this empty list.";
  elements.confirmDeleteButton.textContent = "Delete list";
  elements.confirmDialog.showModal();
}

// Small lookup helpers keep event handlers focused on the action, not array traversal.
function findList(listId) {
  return appState.project?.lists.find((list) => list.id === listId) ?? null;
}

function findCard(cardId) {
  for (const list of appState.project?.lists ?? []) {
    const card = list.cards.find((item) => item.id === cardId);
    if (card) return { card, list };
  }
  return null;
}

function closeDialogFromButton(event) {
  const closeButton = event.target.closest("[data-close-dialog]");
  if (!closeButton) return;
  closeButton.closest("dialog").close();
}

function handleListSubmit(event) {
  event.preventDefault();
  const name = elements.listNameInput.value.trim();
  if (!name) return;

  const existing = appState.activeDialogListId ? findList(appState.activeDialogListId) : null;
  if (existing) {
    existing.name = name;
  } else {
    appState.project.lists.push({ id: createId(), name, cards: [] });
  }

  elements.listDialog.close();
  markDirty();
  renderBoard();
}

function handleCardSubmit(event) {
  event.preventDefault();
  const title = elements.cardTitleInput.value.trim();
  if (!title || !appState.activeCard) return;

  const originalList = findList(appState.activeCard.listId);
  const destinationList = findList(elements.cardListSelect.value);
  if (!originalList || !destinationList) return;

  const effortInput = elements.cardEffortInput.value.trim();
  const effort = effortInput === "" ? "" : Number(effortInput);
  const cardData = {
    title,
    description: elements.cardDescriptionInput.value.trim(),
    effort,
  };

  if (appState.activeCard.cardId) {
    const cardIndex = originalList.cards.findIndex((item) => item.id === appState.activeCard.cardId);
    if (cardIndex >= 0) {
      const [card] = originalList.cards.splice(cardIndex, 1);
      Object.assign(card, cardData);

      if (originalList.id === destinationList.id) {
        originalList.cards.splice(cardIndex, 0, card);
      } else {
        destinationList.cards.push(card);
      }
    }
  } else {
    destinationList.cards.push({ id: createId(), ...cardData });
  }

  elements.cardDialog.close();
  markDirty();
  renderBoard();
}

function deleteActiveCard() {
  if (!appState.activeCard) return;
  const list = findList(appState.activeCard.listId);
  if (!list) return;

  list.cards = list.cards.filter((card) => card.id !== appState.activeCard.cardId);
  elements.cardDialog.close();
  markDirty();
  renderBoard();
}

// Confirming a delete removes the list and all cards it contains in one update.
function confirmDeleteList(event) {
  event.preventDefault();
  const listId = appState.pendingDeleteListId;
  if (!listId) return;

  appState.project.lists = appState.project.lists.filter((list) => list.id !== listId);
  appState.pendingDeleteListId = null;
  elements.confirmDialog.close();
  markDirty();
  renderBoard();
}

// Drag handlers move existing objects between columns without recreating their IDs.
function handleCardListDragOver(event) {
  if (appState.draggedListId) return;
  if (!appState.draggedCardId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
}

// Card drops can reorder within a list or move a card to a different list.
function handleCardDrop(event, targetListId, targetCardId) {
  if (!appState.draggedCardId) return;
  event.preventDefault();

  const source = findCard(appState.draggedCardId);
  const targetList = findList(targetListId);
  if (!source || !targetList) return;

  source.list.cards = source.list.cards.filter((card) => card.id !== source.card.id);
  let insertAt = targetList.cards.length;

  if (targetCardId) {
    insertAt = targetList.cards.findIndex((card) => card.id === targetCardId);
    if (insertAt < 0) insertAt = targetList.cards.length;
  }

  targetList.cards.splice(insertAt, 0, source.card);
  appState.draggedCardId = null;
  markDirty();
  renderBoard();
}

function handleColumnDragOver(event) {
  if (appState.draggedListId) {
    event.preventDefault();
    this.classList.add("is-drop-target");
    return;
  }
  handleCardListDragOver(event);
}

function handleColumnDragLeave(event) {
  if (!this.contains(event.relatedTarget)) {
    this.classList.remove("is-drop-target");
  }
}

function handleColumnDrop(event, targetListId) {
  if (appState.draggedListId) {
    event.preventDefault();
    const sourceIndex = appState.project.lists.findIndex((list) => list.id === appState.draggedListId);
    const targetIndex = appState.project.lists.findIndex((list) => list.id === targetListId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;

    const [list] = appState.project.lists.splice(sourceIndex, 1);
    appState.project.lists.splice(targetIndex, 0, list);
    appState.draggedListId = null;
    markDirty();
    renderBoard();
    return;
  }

  handleCardDrop(event, targetListId, null);
}

function clearDropTargets() {
  document.querySelectorAll(".is-dragging, .is-drop-target").forEach((element) => {
    element.classList.remove("is-dragging", "is-drop-target");
  });
}

// Save through the file handle when available; otherwise offer a normal browser download.
async function saveProject(saveAs = false) {
  if (!appState.project) return;

  appState.project.name = elements.projectName.value.trim() || "Untitled project";
  appState.project.notes = sanitizeRichText(elements.notesEditor.innerHTML);
  elements.projectName.value = appState.project.name;

  const data = JSON.stringify(appState.project, null, 2);

  try {
    if (!saveAs && appState.fileHandle) {
      const writable = await appState.fileHandle.createWritable();
      await writable.write(data);
      await writable.close();
    } else if (window.showSaveFilePicker) {
      appState.fileHandle = await window.showSaveFilePicker({
        suggestedName: `${sanitizeFileName(appState.project.name)}.ferntools`,
        types: [{
          description: "Ferntools project",
          accept: { "application/json": [".ferntools"] },
        }],
      });
      const writable = await appState.fileHandle.createWritable();
      await writable.write(data);
      await writable.close();
      appState.currentFileName = appState.fileHandle.name;
    } else {
      downloadProject(data);
    }

    appState.isDirty = false;
    updateSaveStatus();
    if (appState.currentFileName) {
      void rememberRecentProject(appState.currentFileName, appState.fileHandle, appState.project.name);
    }
    showToast("Project saved.");
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("Could not save project:", error);
    showToast("Could not save the project. Try Save as to download a copy.");
  }
}

// Browsers without writable file handles receive a downloadable .ferntools JSON file.
function downloadProject(data) {
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sanitizeFileName(appState.project.name)}.ferntools`;
  link.click();
  URL.revokeObjectURL(url);
  appState.currentFileName = link.download;
}

// Recent names are safe to store in localStorage; browser file handles live in IndexedDB separately.
function readRecentProjects() {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_FILES_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string" && typeof item.fileName === "string") : [];
  } catch {
    return [];
  }
}

// IndexedDB keeps reusable file handles where the browser supports that feature.
function openRecentHandlesDb() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB is unavailable."));
  if (!appState.recentDbPromise) {
    appState.recentDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(RECENT_HANDLES_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("handles")) {
          request.result.createObjectStore("handles", { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return appState.recentDbPromise;
}

async function saveRecentHandle(id, handle) {
  const db = await openRecentHandlesDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("handles", "readwrite");
    transaction.objectStore("handles").put({ id, handle });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
}

async function getRecentHandle(id) {
  const db = await openRecentHandlesDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction("handles", "readonly").objectStore("handles").get(id);
    request.onsuccess = () => resolve(request.result?.handle ?? null);
    request.onerror = () => reject(request.error);
  });
}

// Store the recent-file summary locally and the optional reusable file handle separately.
async function rememberRecentProject(fileName, fileHandle, projectName) {
  const records = readRecentProjects();
  const existing = records.find((item) => item.fileName === fileName);
  const id = existing?.id ?? createId();
  if (fileHandle) {
    try {
      await saveRecentHandle(id, fileHandle);
    } catch (error) {
      console.warn("Could not remember this file handle:", error);
    }
  }
  const updated = [
    { id, fileName, projectName: projectName || fileName, lastOpened: Date.now() },
    ...records.filter((item) => item.id !== id),
  ].slice(0, 8);
  try {
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(updated));
  } catch (error) {
    console.warn("Could not save recent files:", error);
  }
  renderRecentProjects();
}

// Recent entries are shortcuts, not copies of project data; inaccessible files can be picked again.
function renderRecentProjects() {
  const records = readRecentProjects();
  elements.recentFilesList.replaceChildren();
  elements.recentFilesEmpty.classList.toggle("is-hidden", records.length > 0);

  records.forEach((record) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "recent-file-row";
    row.setAttribute("aria-label", `Open ${record.projectName} from ${record.fileName}`);

    const details = document.createElement("span");
    details.className = "recent-file-details";
    const title = document.createElement("strong");
    title.textContent = record.projectName;
    const fileName = document.createElement("span");
    fileName.textContent = record.fileName;
    details.append(title, fileName);

    const date = document.createElement("time");
    date.className = "recent-file-date";
    const lastOpened = Number.isFinite(Number(record.lastOpened)) ? Number(record.lastOpened) : Date.now();
    date.dateTime = new Date(lastOpened).toISOString();
    date.textContent = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(lastOpened);

    row.append(details, date);
    row.addEventListener("click", () => openRecentProject(record));
    elements.recentFilesList.append(row);
  });
}

// Reopen a recent file directly when permitted; fall back to asking the user to locate it.
async function openRecentProject(record) {
  let handle = null;
  try {
    handle = await getRecentHandle(record.id);
  } catch (error) {
    console.warn("Could not restore the recent file handle:", error);
  }
  if (!handle) {
    showToast("Choose the file again to reopen it.");
    await openProjectWithPicker();
    return;
  }
  if (appState.isDirty && !window.confirm("You have unsaved changes. Open this recent project without saving?")) return;

  try {
    let permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission !== "granted") permission = await handle.requestPermission({ mode: "readwrite" });
    if (permission !== "granted") {
      showToast("File access was not granted. Choose the project file to reopen it.");
      await openProjectWithPicker();
      return;
    }
    const file = await handle.getFile();
    await loadProjectFile(file, handle);
  } catch (error) {
    console.warn("Could not reopen the recent project:", error);
    showToast("Could not access that file. Choose it again to reopen it.");
    await openProjectWithPicker();
  }
}

function sanitizeFileName(name) {
  const safeName = name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .trim()
    .replace(/[ _]+/g, "-");

  return safeName || "ferntools-project";
}

// The file picker is the common fallback for browsers without direct file-handle access.
async function openProjectWithPicker() {
  if (appState.isDirty && !window.confirm("You have unsaved changes. Open another project without saving?")) {
    return;
  }

  if (window.showOpenFilePicker) {
    try {
      const [fileHandle] = await window.showOpenFilePicker({
        multiple: false,
        types: [{
          description: "Ferntools project",
          accept: { "application/json": [".ferntools", ".json"] },
        }],
      });
      const file = await fileHandle.getFile();
      await loadProjectFile(file, fileHandle);
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Could not open project:", error);
        showToast("Could not open that project file.");
      }
    }
    return;
  }

  elements.fileInput.click();
}

// Parse, normalize, and display one project file; invalid files leave the current view untouched.
async function loadProjectFile(file, fileHandle = null) {
  try {
    const content = JSON.parse(await file.text());
    const project = normalizeProject(content);
    switchToProject(project, { fileHandle, fileName: file.name, isDirty: false });
    void rememberRecentProject(file.name, fileHandle, project.name);
  } catch (error) {
    console.error("Invalid project file:", error);
    showToast("That file could not be opened as a Ferntools project.");
  }
}

// Validate and fill missing fields so older or hand-edited project files still open reliably.
function normalizeProject(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.lists)) {
    throw new Error("Project file is missing its lists.");
  }

  return {
    format: "ferntools-project",
    version: 1,
    name: typeof value.name === "string" ? value.name : "Untitled project",
    notes: typeof value.notes === "string" ? sanitizeRichText(value.notes) : "",
    lists: value.lists.map((list) => ({
      id: typeof list.id === "string" ? list.id : createId(),
      name: typeof list.name === "string" ? list.name : "Untitled list",
      cards: Array.isArray(list.cards) ? list.cards.map((card) => ({
        id: typeof card.id === "string" ? card.id : createId(),
        title: typeof card.title === "string" ? card.title : "Untitled card",
        description: typeof card.description === "string" ? card.description : "",
        effort: card.effort === "" || card.effort === null || card.effort === undefined
          ? ""
          : Number(card.effort),
      })) : [],
    })),
  };
}

// Only supported formatting is copied into the saved document; scripts and unknown tags are discarded.
function sanitizeRichText(html) {
  const documentFragment = new DOMParser().parseFromString(html, "text/html");
  const allowedTags = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "S", "STRIKE", "A", "H2", "H3", "UL", "OL", "LI", "DIV", "BLOCKQUOTE"]);

  function copySafeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent ?? "");
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return document.createDocumentFragment();
    }

    const tagName = node.tagName.toUpperCase();
    const children = [...node.childNodes].map(copySafeNode);

    if (!allowedTags.has(tagName)) {
      const unwrapped = document.createDocumentFragment();
      children.forEach((child) => unwrapped.append(child));
      return unwrapped;
    }

    const safeTag = tagName === "DIV" ? "P" : tagName.toLowerCase();
    const safeElement = document.createElement(safeTag);
    if (tagName === "A") {
      const safeUrl = sanitizeLinkUrl(node.getAttribute("href") ?? "");
      if (!safeUrl) {
        const unwrapped = document.createDocumentFragment();
        children.forEach((child) => unwrapped.append(child));
        return unwrapped;
      }
      safeElement.setAttribute("href", safeUrl);
    }
    if (["P", "DIV", "H2", "H3", "BLOCKQUOTE"].includes(tagName)) {
      const alignment = node.style.textAlign;
      if (["left", "center", "right", "justify"].includes(alignment)) {
        safeElement.style.textAlign = alignment;
      }
    }
    children.forEach((child) => safeElement.append(child));
    return safeElement;
  }

  const cleanDocument = document.createDocumentFragment();
  [...documentFragment.body.childNodes].forEach((node) => cleanDocument.append(copySafeNode(node)));
  const wrapper = document.createElement("div");
  wrapper.append(cleanDocument);
  return wrapper.innerHTML;
}

// Links may use web, email, or phone protocols; other schemes are rejected before saving.
function sanitizeLinkUrl(value) {
  try {
    const url = new URL(value, window.location.href);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function openLinkDialog() {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !elements.notesEditor.contains(range.commonAncestorContainer)) {
    showToast("Place the cursor in your notes before inserting a link.");
    return;
  }

  appState.savedLinkRange = range.cloneRange();
  elements.linkTextInput.value = selection.toString();
  elements.linkUrlInput.value = "";
  elements.linkDialog.showModal();
  elements.linkUrlInput.focus();
}

// Restore the text selection captured before the link dialog opened and insert one safe anchor.
function insertLink(event) {
  event.preventDefault();
  const label = elements.linkTextInput.value.trim();
  const safeUrl = sanitizeLinkUrl(elements.linkUrlInput.value.trim());
  const range = appState.savedLinkRange;
  if (!label || !safeUrl || !range) return;

  const anchor = document.createElement("a");
  anchor.href = safeUrl;
  anchor.textContent = label;
  range.deleteContents();
  range.insertNode(anchor);
  range.setStartAfter(anchor);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  appState.savedLinkRange = null;
  elements.linkDialog.close();
  elements.notesEditor.focus();
  elements.notesEditor.dispatchEvent(new Event("input", { bubbles: true }));
}

// Backspace removes one paragraph indent at its start instead of deleting the previous paragraph.
function outdentAtParagraphStart() {
  const selection = window.getSelection();
  if (!selection?.isCollapsed || !selection.anchorNode) return false;

  const anchorElement = selection.anchorNode.nodeType === Node.ELEMENT_NODE
    ? selection.anchorNode
    : selection.anchorNode.parentElement;
  if (!anchorElement || !elements.notesEditor.contains(anchorElement)) return false;

  const block = anchorElement.closest("li, p, h2, h3, div");
  if (!block || block === elements.notesEditor) return false;

  const beforeCaret = document.createRange();
  beforeCaret.selectNodeContents(block);
  beforeCaret.setEnd(selection.anchorNode, selection.anchorOffset);
  if (beforeCaret.toString().length > 0) return false;

  const isIndented = Boolean(anchorElement.closest("blockquote"))
    || (block.tagName === "LI" && block.parentElement?.parentElement !== elements.notesEditor)
    || Number.parseFloat(window.getComputedStyle(block).marginLeft) > 0;
  if (!isIndented) return false;

    // The browser's contenteditable command API performs the edit inside the existing notes selection.
    document.execCommand("outdent", false);
  elements.notesEditor.dispatchEvent(new Event("input", { bubbles: true }));
  updateFormatToolbar();
  return true;
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  clearTimeout(appState.toastTimer);
  appState.toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 2600);
}

// Reflect formatting at the caret in the toolbar, including changes made with keyboard shortcuts.
function updateFormatToolbar() {
  const selection = window.getSelection();
  const anchor = selection?.anchorNode;
  const anchorElement = anchor?.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
  const isInEditor = Boolean(anchorElement && elements.notesEditor.contains(anchorElement));

  if (!isInEditor) return;

  const currentSelection = {
    anchorNode: selection.anchorNode,
    anchorOffset: selection.anchorOffset,
    focusNode: selection.focusNode,
    focusOffset: selection.focusOffset,
  };
  const previousSelection = appState.lastEditorSelection;
  const selectionMoved = previousSelection && (
    previousSelection.anchorNode !== currentSelection.anchorNode
    || previousSelection.anchorOffset !== currentSelection.anchorOffset
    || previousSelection.focusNode !== currentSelection.focusNode
    || previousSelection.focusOffset !== currentSelection.focusOffset
  );
  // A new caret position must use the document's formatting instead of a shortcut's temporary state.
  if (selectionMoved) appState.formatOverrides = {};
  appState.lastEditorSelection = currentSelection;

  const block = anchorElement.closest("h2, h3, p, li, div");
  const blockTag = block?.tagName.toLowerCase();
  const computedStyle = window.getComputedStyle(anchorElement);
  const hasInlineMark = (selector) => Boolean(anchorElement.closest(selector));
  const insideUnorderedList = hasInlineMark("ul");
  const insideOrderedList = hasInlineMark("ol");
  const activeCommands = {
    bold: hasInlineMark("strong, b") || Number.parseInt(computedStyle.fontWeight, 10) >= 600 || document.queryCommandState("bold"),
    italic: hasInlineMark("em, i") || computedStyle.fontStyle === "italic" || document.queryCommandState("italic"),
    underline: hasInlineMark("u") || computedStyle.textDecorationLine.includes("underline") || document.queryCommandState("underline"),
    strikeThrough: hasInlineMark("s, strike, del") || computedStyle.textDecorationLine.includes("line-through") || document.queryCommandState("strikeThrough"),
    insertUnorderedList: insideUnorderedList || document.queryCommandState("insertUnorderedList"),
    insertOrderedList: insideOrderedList || document.queryCommandState("insertOrderedList"),
    justifyLeft: computedStyle.textAlign === "left" || computedStyle.textAlign === "start" || document.queryCommandState("justifyLeft"),
    justifyCenter: computedStyle.textAlign === "center" || document.queryCommandState("justifyCenter"),
    justifyRight: computedStyle.textAlign === "right" || computedStyle.textAlign === "end" || document.queryCommandState("justifyRight"),
  };

  document.querySelectorAll(".format-button").forEach((button) => {
    const command = button.dataset.command;
    const active = command === "formatBlock"
      ? (button.dataset.value === "h2" && blockTag === "h2")
        || (button.dataset.value === "h3" && blockTag === "h3")
        || (button.dataset.value === "p" && (blockTag === "p" || blockTag === "div"))
      : appState.formatOverrides[command] ?? Boolean(activeCommands[command]);
    setFormatButtonActive(button, active);
  });
}

// Keep visual state and screen-reader state in agreement for toggle-style formatting controls.
function setFormatButtonActive(button, active) {
  button.classList.toggle("is-active", active);
  button.setAttribute("aria-pressed", String(active));
}

// Centralize UI wiring so generated board items can bind their local interactions when rendered.
function installEventListeners() {
  elements.createProjectButton.addEventListener("click", () => {
    if (appState.project && appState.isDirty && !window.confirm("Start a new project and discard unsaved changes?")) return;
    switchToProject(createProject(), { isDirty: true });
    elements.projectName.focus();
    elements.projectName.select();
  });
  elements.openProjectButton.addEventListener("click", openProjectWithPicker);
  elements.installAppButton.addEventListener("click", installApp);
  elements.closeProjectButton.addEventListener("click", goHome);
  elements.returnToProjectButton.addEventListener("click", returnToProject);
  elements.homeButton.addEventListener("click", showWelcomeScreen);
  elements.settingsButton.addEventListener("click", () => {
    const settingsAreOpen = elements.settingsButton.getAttribute("aria-pressed") === "true";
    showHomePanel(settingsAreOpen ? "recent" : "settings");
  });
  document.querySelectorAll('input[name="appearance"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) applyAppearance(input.value);
    });
  });
  elements.fileInput.addEventListener("change", async (event) => {
    const [file] = event.target.files;
    if (file) await loadProjectFile(file);
    event.target.value = "";
  });
  elements.saveProjectButton.addEventListener("click", () => saveProject());
  elements.saveAsButton.addEventListener("click", () => saveProject(true));
  elements.projectName.addEventListener("input", () => {
    if (!appState.project) return;
    appState.project.name = elements.projectName.value;
    markDirty();
  });
  elements.listForm.addEventListener("submit", handleListSubmit);
  elements.cardForm.addEventListener("submit", handleCardSubmit);
  elements.linkForm.addEventListener("submit", insertLink);
  elements.insertLinkButton.addEventListener("click", openLinkDialog);
  elements.deleteCardButton.addEventListener("click", deleteActiveCard);
  elements.confirmForm.addEventListener("submit", confirmDeleteList);
  document.addEventListener("click", closeDialogFromButton);
  elements.notesEditor.addEventListener("input", () => {
    if (!appState.project) return;
    appState.project.notes = elements.notesEditor.innerHTML;
    markDirty();
    updateFormatToolbar();
  });
  document.addEventListener("selectionchange", updateFormatToolbar);
  elements.notesEditor.addEventListener("keyup", updateFormatToolbar);
  elements.notesEditor.addEventListener("mouseup", updateFormatToolbar);
  document.addEventListener("keydown", (event) => {
    if (document.activeElement === elements.notesEditor && event.key === "Backspace" && outdentAtParagraphStart()) {
      event.preventDefault();
      return;
    }

    // Tab indents notes text instead of moving focus out of the editor.
    if (document.activeElement === elements.notesEditor && event.key === "Tab") {
      event.preventDefault();
      // Preserve native editor undo and selection behavior for Tab and Shift+Tab indentation.
      document.execCommand(event.shiftKey ? "outdent" : "indent", false);
      elements.notesEditor.dispatchEvent(new Event("input", { bubbles: true }));
      updateFormatToolbar();
      return;
    }

    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "s" && appState.project) {
      event.preventDefault();
      void saveProject(event.shiftKey);
      return;
    }
    if (document.activeElement !== elements.notesEditor) return;
    // Keep common formatting and save shortcuts working in the notes editor.
    const command = key === "x" && event.shiftKey
      ? "strikeThrough"
      : { b: "bold", i: "italic", u: "underline" }[key];
    if (!command) return;
    event.preventDefault();
      // Use the editor's current selection so shortcuts modify only the text the user is editing.
      document.execCommand(command, false);
    const button = document.querySelector(`.format-button[data-command="${command}"]`);
    const isActive = !button.classList.contains("is-active");
    appState.formatOverrides[command] = isActive;
    setFormatButtonActive(button, isActive);
    const selection = window.getSelection();
    appState.lastEditorSelection = selection ? {
      anchorNode: selection.anchorNode,
      anchorOffset: selection.anchorOffset,
      focusNode: selection.focusNode,
      focusOffset: selection.focusOffset,
    } : null;
    elements.notesEditor.dispatchEvent(new Event("input", { bubbles: true }));
    updateFormatToolbar();
  });

  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => selectTab(button.dataset.tab));
  });

  document.querySelectorAll(".format-button").forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
    if (button === elements.insertLinkButton) return;
    button.addEventListener("click", () => {
      elements.notesEditor.focus();
      document.execCommand(button.dataset.command, false, button.dataset.value ?? null);
      if (!["formatBlock", "indent", "outdent"].includes(button.dataset.command)) {
        const isActive = !button.classList.contains("is-active");
        appState.formatOverrides[button.dataset.command] = isActive;
        setFormatButtonActive(button, isActive);
        const selection = window.getSelection();
        appState.lastEditorSelection = selection ? {
          anchorNode: selection.anchorNode,
          anchorOffset: selection.anchorOffset,
          focusNode: selection.focusNode,
          focusOffset: selection.focusOffset,
        } : null;
      }
      elements.notesEditor.dispatchEvent(new Event("input", { bubbles: true }));
      updateFormatToolbar();
    });
  });

  window.addEventListener("beforeunload", (event) => {
    if (!appState.isDirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
}

// Use the browser install prompt when available and show platform-specific directions otherwise.
async function installApp() {
  if (appState.installPrompt) {
    appState.installPrompt.prompt();
    const { outcome } = await appState.installPrompt.userChoice;
    appState.installPrompt = null;
    if (outcome === "accepted") {
      hideInstallPromptControls();
    }
    return;
  }

  elements.installHelp.textContent = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? "In Safari, tap Share, then Add to Home Screen to install Ferntools."
    : "Open your browser menu and choose Install Ferntools or Add to desktop. You can then pin it to your taskbar or dock.";
}

function hideInstallPromptControls() {
  elements.installAppButton.style.display = "none";
  elements.installHelp.style.display = "none";
}

// Hide install controls inside an installed app and remember the browser prompt when offered.
function setupInstallPrompt() {
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (isInstalled) {
    hideInstallPromptControls();
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    appState.installPrompt = event;
  });
  window.addEventListener("appinstalled", () => {
    appState.installPrompt = null;
    hideInstallPromptControls();
  });
}

// The service worker caches the app shell so it can open offline after the first successful load.
function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Offline support could not be enabled:", error);
    });
  });
}

// Startup order matters: wire controls, read preferences/recent files, then enable offline support.
installEventListeners();
setupInstallPrompt();
setupAppearance();
renderRecentProjects();
registerServiceWorker();
