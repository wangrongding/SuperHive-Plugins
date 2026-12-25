/* global document, window, SuperHive */
(function () {
  "use strict";

  const hive = SuperHive.createPluginClient();
  const $ = (id) => document.getElementById(id);

  const CATEGORIES = ["all", "link", "doc", "snippet", "other"];
  let locale = "zh";
  let ops = new Set();
  let activeCategory = "all";
  let searchQuery = "";
  let records = [];

  const text = (zh, en) => (locale === "en" ? en : zh);

  const categoryLabel = (category) => {
    const map = {
      all: text("全部", "All"),
      link: text("链接", "Links"),
      doc: text("文档", "Docs"),
      snippet: text("片段", "Snippets"),
      other: text("其他", "Other"),
    };
    return map[category] || category;
  };

  function setError(message) {
    const el = $("error");
    el.hidden = !message;
    el.textContent = message || "";
  }

  function applyContext(ctx) {
    if (!ctx) return;
    document.documentElement.dataset.theme = ctx.theme || "light";
    locale = ctx.locale === "en" ? "en" : "zh";
    ops = new Set(ctx.operations || []);
    $("heading").textContent = text("房间书签", "Room Bookmarks");
    $("toggle-create").textContent = text("+ 收藏", "+ Save");
    $("toggle-create").hidden = !ops.has("create");
    $("title-input").placeholder = text("标题…", "Title…");
    $("url-input").placeholder = text("链接地址（可选，如 https://...）", "URL (optional)");
    $("content-input").placeholder = text("说明或常用片段（可选）", "Notes or snippet (optional)");
    $("pinned-label").textContent = text("置顶", "Pin");
    $("cancel-create").textContent = text("取消", "Cancel");
    $("submit-create").textContent = text("保存", "Save");
    $("search-input").placeholder = text("搜索书签或片段…", "Search bookmarks or snippets…");
    const cat = $("category-select");
    cat.options[0].textContent = text("链接", "Link");
    cat.options[1].textContent = text("文档", "Doc");
    cat.options[2].textContent = text("片段", "Snippet");
    cat.options[3].textContent = text("其他", "Other");
  }

  async function runAction(payload) {
    setError("");
    try {
      await hive.actions.run(payload);
      await loadAll();
    } catch (error) {
      setError(error.message || String(error));
    }
  }

  function renderTabs() {
    const nav = $("tabs");
    nav.textContent = "";
    for (const category of CATEGORIES) {
      const count =
        category === "all"
          ? records.length
          : records.filter((r) => r.data.category === category).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab" + (activeCategory === category ? " active" : "");
      btn.textContent = `${categoryLabel(category)} (${count})`;
      btn.addEventListener("click", () => {
        activeCategory = category;
        void hive.storage.set("category", category).catch(() => {});
        renderTabs();
        renderList();
      });
      nav.append(btn);
    }
  }

  function renderList() {
    const list = $("list");
    list.textContent = "";
    const q = searchQuery.trim().toLowerCase();
    const visible = records
      .filter((r) => activeCategory === "all" || r.data.category === activeCategory)
      .filter((r) => {
        if (!q) return true;
        const hay = [r.data.title, r.data.url, r.data.content].join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => Number(Boolean(b.data.pinned)) - Number(Boolean(a.data.pinned)));

    if (visible.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = text(
        "还没有书签。点「+ 收藏」或输入 /save 标题。",
        "No bookmarks yet. Click + Save or use /save <title>.",
      );
      list.append(empty);
      return;
    }

    for (const record of visible) {
      const li = document.createElement("li");
      li.className = "card item";

      const head = document.createElement("div");
      head.className = "item-head";
      const title = document.createElement("span");
      title.className = "item-title";
      title.textContent = (record.data.pinned ? "📌 " : "") + String(record.data.title || "");
      const badge = document.createElement("span");
      badge.className = "pill" + (record.data.pinned ? " pinned" : "");
      badge.textContent = categoryLabel(String(record.data.category || "other"));
      head.append(title, badge);
      li.append(head);

      if (record.data.url) {
        const urlEl = document.createElement("div");
        urlEl.className = "url";
        urlEl.textContent = String(record.data.url);
        li.append(urlEl);
      }

      if (record.data.content) {
        const contentEl = document.createElement("p");
        contentEl.className = "content";
        contentEl.textContent = String(record.data.content);
        li.append(contentEl);
      }

      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = `${record.actor.name} · v${record.version}`;
      li.append(meta);

      const actions = document.createElement("div");
      actions.className = "actions";

      const insertBtn = document.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "btn primary";
      insertBtn.textContent = text("插入输入框", "Insert");
      insertBtn.addEventListener("click", () => {
        const parts = [
          record.data.url ? `[${record.data.title}](${record.data.url})` : String(record.data.title),
          record.data.content ? String(record.data.content) : "",
        ].filter(Boolean);
        void hive.composer.insert(parts.join("\n")).catch((err) => setError(err.message));
      });
      actions.append(insertBtn);

      if (ops.has("update")) {
        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = "btn";
        pinBtn.textContent = record.data.pinned ? text("取消置顶", "Unpin") : text("置顶", "Pin");
        pinBtn.addEventListener("click", () =>
          runAction({
            resource: "items",
            action: "togglePin",
            id: record.id,
            expectedVersion: record.version,
            input: { pinned: !record.data.pinned },
            clientMessageId: SuperHive.createClientMessageId("pin"),
          }),
        );
        actions.append(pinBtn);
      }

      if (ops.has("delete")) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn danger";
        del.textContent = text("删除", "Delete");
        del.addEventListener("click", () =>
          runAction({
            resource: "items",
            action: "delete",
            id: record.id,
            expectedVersion: record.version,
            clientMessageId: SuperHive.createClientMessageId("del"),
          }),
        );
        actions.append(del);
      }

      li.append(actions);
      list.append(li);
    }
  }

  async function loadAll() {
    setError("");
    const page = await hive.records.list({ resource: "items", limit: 50 });
    records = page.records || [];
    renderTabs();
    renderList();
  }

  $("toggle-create").addEventListener("click", () => {
    const form = $("create-form");
    form.hidden = !form.hidden;
    if (!form.hidden) $("title-input").focus();
  });

  $("cancel-create").addEventListener("click", () => {
    $("create-form").hidden = true;
  });

  $("search-input").addEventListener("input", (event) => {
    searchQuery = event.target.value || "";
    renderList();
  });

  $("create-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const title = $("title-input").value.trim();
    if (!title) return;
    const url = $("url-input").value.trim();
    const content = $("content-input").value.trim();
    const category = $("category-select").value || "link";
    const pinned = $("pinned-input").checked;
    const input = { title, category, pinned };
    if (url) input.url = url;
    if (content) input.content = content;

    void runAction({
      resource: "items",
      action: "add",
      input,
      clientMessageId: SuperHive.createClientMessageId("add"),
    }).then(() => {
      $("title-input").value = "";
      $("url-input").value = "";
      $("content-input").value = "";
      $("pinned-input").checked = false;
      $("create-form").hidden = true;
    });
  });

  hive.events.on("context", (ctx) => {
    applyContext(ctx);
    void loadAll().catch((err) => setError(err.message));
  });

  hive.events.on("command", ({ name, args }) => {
    if (name !== "save" || !ops.has("create")) return;
    $("create-form").hidden = false;
    const raw = (args || "").trim();
    if (/^https?:\/\//i.test(raw)) {
      $("url-input").value = raw;
      $("title-input").focus();
    } else {
      $("title-input").value = raw;
      $("title-input").focus();
    }
  });

  async function start() {
    applyContext(await hive.context.get());
    const saved = await hive.storage.get("category").catch(() => ({ value: null }));
    if (saved && saved.value && CATEGORIES.includes(saved.value)) {
      activeCategory = saved.value;
    }
    const stop = await hive.events.subscribe(() => {
      void loadAll().catch((err) => setError(err.message));
    });
    window.addEventListener("pagehide", stop, { once: true });
    await loadAll();
  }

  start().catch((err) => setError(err.message));
})();
