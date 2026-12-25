/* global document, window, prompt, SuperHive */
(function () {
  "use strict";

  const hive = SuperHive.createPluginClient();
  const $ = (id) => document.getElementById(id);

  const STATUSES = ["all", "todo", "doing", "review", "done"];
  let locale = "zh";
  let ops = new Set();
  let members = [];
  let activeFilter = "all";
  let records = [];

  const text = (zh, en) => (locale === "en" ? en : zh);

  const statusLabel = (status) => {
    const map = {
      all: text("全部", "All"),
      todo: text("待办", "To Do"),
      doing: text("进行中", "Doing"),
      review: text("待复核", "Review"),
      done: text("已完成", "Done"),
    };
    return map[status] || status;
  };

  const priorityLabel = (priority) => {
    const map = {
      high: text("高", "High"),
      medium: text("中", "Med"),
      low: text("低", "Low"),
    };
    return map[priority] || priority;
  };

  function setError(message) {
    const el = $("error");
    el.hidden = !message;
    el.textContent = message || "";
  }

  function memberName(id) {
    if (!id) return text("未指派", "Unassigned");
    const found = members.find((m) => m.id === id);
    return found ? found.name : id;
  }

  function populateMembers() {
    const select = $("assignee-select");
    const current = select.value;
    select.textContent = "";
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = text("未指派", "Unassigned");
    select.append(emptyOpt);
    for (const member of members) {
      const opt = document.createElement("option");
      opt.value = member.id;
      opt.textContent = member.name + (member.type === "agent" ? " (Agent)" : "");
      select.append(opt);
    }
    select.value = current;
  }

  function applyContext(ctx) {
    if (!ctx) return;
    document.documentElement.dataset.theme = ctx.theme || "light";
    locale = ctx.locale === "en" ? "en" : "zh";
    ops = new Set(ctx.operations || []);
    $("heading").textContent = text("任务看板", "Task Board");
    $("toggle-create").textContent = text("+ 新建任务", "+ New Task");
    $("toggle-create").hidden = !ops.has("create");
    $("title-input").placeholder = text("任务标题…", "Task title…");
    $("desc-input").placeholder = text("补充说明（可选）", "Description (optional)");
    $("cancel-create").textContent = text("取消", "Cancel");
    $("submit-create").textContent = text("保存", "Save");
    const prio = $("priority-select");
    prio.options[0].textContent = text("中优先级", "Medium priority");
    prio.options[1].textContent = text("高优先级", "High priority");
    prio.options[2].textContent = text("低优先级", "Low priority");
    populateMembers();
  }

  function renderTabs() {
    const nav = $("tabs");
    nav.textContent = "";
    for (const status of STATUSES) {
      const count =
        status === "all"
          ? records.length
          : records.filter((r) => r.data.status === status).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab" + (activeFilter === status ? " active" : "");
      btn.textContent = `${statusLabel(status)} (${count})`;
      btn.addEventListener("click", () => {
        activeFilter = status;
        void hive.storage.set("filter", status).catch(() => {});
        renderList();
        renderTabs();
      });
      nav.append(btn);
    }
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

  function renderList() {
    const list = $("list");
    list.textContent = "";
    const visible =
      activeFilter === "all"
        ? records
        : records.filter((r) => r.data.status === activeFilter);

    if (visible.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = text(
        "当前列还没有任务。点「+ 新建任务」或输入 /task 标题。",
        "No tasks here yet. Click + New Task or use /task <title>.",
      );
      list.append(empty);
      return;
    }

    for (const record of visible) {
      const li = document.createElement("li");
      li.className = "card task";

      const head = document.createElement("div");
      head.className = "task-head";
      const title = document.createElement("span");
      title.className = "task-title";
      title.textContent = String(record.data.title || "");
      const prio = document.createElement("span");
      const pVal = String(record.data.priority || "medium");
      prio.className = `pill ${pVal}`;
      prio.textContent = priorityLabel(pVal);
      head.append(title, prio);
      li.append(head);

      if (record.data.description) {
        const desc = document.createElement("p");
        desc.className = "task-desc";
        desc.textContent = String(record.data.description);
        li.append(desc);
      }

      const meta = document.createElement("div");
      meta.className = "task-meta";
      meta.textContent = [
        statusLabel(String(record.data.status || "todo")),
        `${text("负责人", "Assignee")}: ${memberName(record.data.assignee)}`,
        `${record.actor.name} · v${record.version}`,
      ].join(" · ");
      li.append(meta);

      const actions = document.createElement("div");
      actions.className = "actions";
      const status = record.data.status;

      if (ops.has("update")) {
        if (status === "todo" || status === "review") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn";
          btn.textContent = text("开始做", "Start");
          btn.addEventListener("click", () =>
            runAction({
              resource: "tasks",
              action: "start",
              id: record.id,
              expectedVersion: record.version,
              clientMessageId: SuperHive.createClientMessageId("start"),
            }),
          );
          actions.append(btn);
        }
        if (status === "doing") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn";
          btn.textContent = text("交复核", "Submit Review");
          btn.addEventListener("click", () =>
            runAction({
              resource: "tasks",
              action: "submit",
              id: record.id,
              expectedVersion: record.version,
              clientMessageId: SuperHive.createClientMessageId("submit"),
            }),
          );
          actions.append(btn);
        }
        if (status !== "done") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn primary";
          btn.textContent = text("完成", "Done");
          btn.addEventListener("click", () =>
            runAction({
              resource: "tasks",
              action: "complete",
              id: record.id,
              expectedVersion: record.version,
              clientMessageId: SuperHive.createClientMessageId("done"),
            }),
          );
          actions.append(btn);
        } else {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn";
          btn.textContent = text("重开", "Reopen");
          btn.addEventListener("click", () => {
            const note = prompt(text("请填写重开原因：", "Reason to reopen:"));
            if (!note || !note.trim()) return;
            void runAction({
              resource: "tasks",
              action: "reopen",
              id: record.id,
              expectedVersion: record.version,
              note: note.trim(),
              clientMessageId: SuperHive.createClientMessageId("reopen"),
            });
          });
          actions.append(btn);
        }
      }

      if (ops.has("delete")) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn danger";
        del.textContent = text("删除", "Delete");
        del.addEventListener("click", () =>
          runAction({
            resource: "tasks",
            action: "delete",
            id: record.id,
            expectedVersion: record.version,
            clientMessageId: SuperHive.createClientMessageId("del"),
          }),
        );
        actions.append(del);
      }

      if (actions.childElementCount > 0) li.append(actions);
      list.append(li);
    }
  }

  async function loadAll() {
    setError("");
    const [page, roomMembers] = await Promise.all([
      hive.records.list({ resource: "tasks", limit: 50 }),
      hive.room.members().catch(() => []),
    ]);
    records = page.records || [];
    members = roomMembers || [];
    populateMembers();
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

  $("create-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const title = $("title-input").value.trim();
    if (!title) return;
    const description = $("desc-input").value.trim();
    const priority = $("priority-select").value || "medium";
    const assignee = $("assignee-select").value || null;
    const input = { title, priority };
    if (description) input.description = description;
    if (assignee) input.assignee = assignee;

    void runAction({
      resource: "tasks",
      action: "create",
      input,
      clientMessageId: SuperHive.createClientMessageId("create"),
    }).then(() => {
      $("title-input").value = "";
      $("desc-input").value = "";
      $("create-form").hidden = true;
    });
  });

  hive.events.on("context", (ctx) => {
    applyContext(ctx);
    void loadAll().catch((err) => setError(err.message));
  });

  hive.events.on("command", ({ name, args }) => {
    if (name !== "task") return;
    if (!ops.has("create")) return;
    $("create-form").hidden = false;
    $("title-input").value = (args || "").trim();
    $("title-input").focus();
  });

  async function start() {
    applyContext(await hive.context.get());
    const saved = await hive.storage.get("filter").catch(() => ({ value: null }));
    if (saved && saved.value && STATUSES.includes(saved.value)) {
      activeFilter = saved.value;
    }
    const stop = await hive.events.subscribe(() => {
      void loadAll().catch((err) => setError(err.message));
    });
    window.addEventListener("pagehide", stop, { once: true });
    await loadAll();
  }

  start().catch((err) => setError(err.message));
})();
