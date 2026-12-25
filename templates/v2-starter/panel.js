/* global document, window, SuperHive */
(function () {
  "use strict";

  const hive = SuperHive.createPluginClient();
  const $ = (id) => document.getElementById(id);

  let locale = "zh";
  let ops = new Set();

  const text = (zh, en) => (locale === "en" ? en : zh);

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
    $("heading").textContent = text("笔记", "Notes");
    $("title").placeholder = text("记一条笔记…", "Add a note…");
    $("submit").textContent = text("添加", "Add");
    $("form").hidden = !ops.has("create");
  }

  async function render() {
    setError("");
    const page = await hive.records.list({ resource: "notes", limit: 50 });
    $("count").textContent = String(page.records.length);
    const list = $("list");
    list.textContent = "";

    if (page.records.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = text("还没有笔记，添加一条或让 Agent 写入。", "No notes yet.");
      list.append(empty);
      return;
    }

    for (const record of page.records) {
      const li = document.createElement("li");
      li.className = "item";

      const left = document.createElement("div");
      const title = document.createElement("div");
      title.textContent = String(record.data.title || "");
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = `${record.actor.name} · v${record.version}`;
      left.append(title, meta);
      li.append(left);

      if (ops.has("delete")) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "delete-btn";
        del.textContent = text("删除", "Delete");
        del.addEventListener("click", () => {
          hive.actions
            .run({
              resource: "notes",
              action: "delete",
              id: record.id,
              expectedVersion: record.version,
              clientMessageId: SuperHive.createClientMessageId("del"),
            })
            .then(() => render())
            .catch((err) => setError(err.message));
        });
        li.append(del);
      }

      list.append(li);
    }
  }

  $("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("title");
    const title = input.value.trim();
    if (!title) return;
    setError("");
    hive.actions
      .run({
        resource: "notes",
        action: "add",
        input: { title },
        clientMessageId: SuperHive.createClientMessageId("add"),
      })
      .then(() => {
        input.value = "";
        return render();
      })
      .catch((err) => setError(err.message));
  });

  hive.events.on("context", (ctx) => {
    applyContext(ctx);
    void render().catch((err) => setError(err.message));
  });

  hive.events.on("command", ({ name, args }) => {
    if (name === "note" && args) {
      $("title").value = args;
      $("title").focus();
    }
  });

  async function start() {
    applyContext(await hive.context.get());
    const stop = await hive.events.subscribe(() => {
      void render().catch((err) => setError(err.message));
    });
    window.addEventListener("pagehide", stop, { once: true });
    await render();
  }

  start().catch((err) => setError(err.message));
})();
