/* global document, window, prompt, SuperHive */
(function () {
  "use strict";

  const hive = SuperHive.createPluginClient();
  const $ = (id) => document.getElementById(id);

  const STATUSES = ["all", "proposed", "accepted", "rejected", "superseded"];
  let locale = "zh";
  let ops = new Set();
  let members = [];
  let activeFilter = "all";
  let records = [];

  const text = (zh, en) => (locale === "en" ? en : zh);

  const statusLabel = (status) => {
    const map = {
      all: text("全部", "All"),
      proposed: text("待拍板", "Proposed"),
      accepted: text("已采纳", "Accepted"),
      rejected: text("已驳回", "Rejected"),
      superseded: text("已替代", "Superseded"),
    };
    return map[status] || status;
  };

  function setError(message) {
    const el = $("error");
    el.hidden = !message;
    el.textContent = message || "";
  }

  function memberName(id) {
    if (!id) return text("未指定", "Unassigned");
    const found = members.find((m) => m.id === id);
    return found ? found.name : id;
  }

  function populateMembers() {
    const select = $("owner-select");
    const current = select.value;
    select.textContent = "";
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = text("未指定责任人", "No owner");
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
    $("heading").textContent = text("决策记录", "Decision Log");
    $("toggle-create").textContent = text("+ 新提案", "+ New Proposal");
    $("toggle-create").hidden = !ops.has("create");
    $("title-input").placeholder = text("决策主题…", "Decision title…");
    $("context-input").placeholder = text("背景与约束（可选）", "Context & constraints (optional)");
    $("decision-input").placeholder = text("结论或建议方案（可选）", "Decision / proposal (optional)");
    $("cancel-create").textContent = text("取消", "Cancel");
    $("submit-create").textContent = text("提交提案", "Propose");
    populateMembers();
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
        renderTabs();
        renderList();
      });
      nav.append(btn);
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
        "还没有决策记录。点「+ 新提案」或输入 /decide 主题。",
        "No decisions recorded yet. Click + New Proposal or use /decide <title>.",
      );
      list.append(empty);
      return;
    }

    for (const record of visible) {
      const li = document.createElement("li");
      li.className = "card entry";

      const head = document.createElement("div");
      head.className = "entry-head";
      const title = document.createElement("span");
      title.className = "entry-title";
      title.textContent = String(record.data.title || "");
      const status = String(record.data.status || "proposed");
      const badge = document.createElement("span");
      badge.className = `pill ${status}`;
      badge.textContent = statusLabel(status);
      head.append(title, badge);
      li.append(head);

      if (record.data.context) {
        const p = document.createElement("p");
        p.className = "block";
        const label = document.createElement("strong");
        label.textContent = text("背景：", "Context: ");
        p.append(label, String(record.data.context));
        li.append(p);
      }

      if (record.data.decision) {
        const p = document.createElement("p");
        p.className = "block";
        const label = document.createElement("strong");
        label.textContent = text("结论：", "Decision: ");
        p.append(label, String(record.data.decision));
        li.append(p);
      }

      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = [
        `${text("责任人", "Owner")}: ${memberName(record.data.owner)}`,
        `${record.actor.name} (${record.action}) · v${record.version}`,
        record.note ? `${text("备注", "Note")}: ${record.note}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      li.append(meta);

      const actions = document.createElement("div");
      actions.className = "actions";

      if (ops.has("update")) {
        if (status === "proposed") {
          const accept = document.createElement("button");
          accept.type = "button";
          accept.className = "btn ok";
          accept.textContent = text("采纳", "Accept");
          accept.addEventListener("click", () =>
            runAction({
              resource: "decisions",
              action: "accept",
              id: record.id,
              expectedVersion: record.version,
              clientMessageId: SuperHive.createClientMessageId("accept"),
            }),
          );

          const reject = document.createElement("button");
          reject.type = "button";
          reject.className = "btn danger";
          reject.textContent = text("驳回", "Reject");
          reject.addEventListener("click", () => {
            const note = prompt(text("请填写驳回理由：", "Reason for rejection:"));
            if (!note || !note.trim()) return;
            void runAction({
              resource: "decisions",
              action: "reject",
              id: record.id,
              expectedVersion: record.version,
              note: note.trim(),
              clientMessageId: SuperHive.createClientMessageId("reject"),
            });
          });
          actions.append(accept, reject);
        } else if (status === "accepted") {
          const supersede = document.createElement("button");
          supersede.type = "button";
          supersede.className = "btn";
          supersede.textContent = text("标记已替代", "Supersede");
          supersede.addEventListener("click", () => {
            const note = prompt(text("请说明被哪项新方案替代：", "Superseded by:"));
            if (!note || !note.trim()) return;
            void runAction({
              resource: "decisions",
              action: "supersede",
              id: record.id,
              expectedVersion: record.version,
              note: note.trim(),
              clientMessageId: SuperHive.createClientMessageId("supersede"),
            });
          });
          actions.append(supersede);
        } else {
          const reopen = document.createElement("button");
          reopen.type = "button";
          reopen.className = "btn";
          reopen.textContent = text("重新提案", "Reopen");
          reopen.addEventListener("click", () => {
            const note = prompt(text("请说明重新讨论的原因：", "Reason to reopen:"));
            if (!note || !note.trim()) return;
            void runAction({
              resource: "decisions",
              action: "reopen",
              id: record.id,
              expectedVersion: record.version,
              note: note.trim(),
              clientMessageId: SuperHive.createClientMessageId("reopen"),
            });
          });
          actions.append(reopen);
        }
      }

      const quote = document.createElement("button");
      quote.type = "button";
      quote.className = "btn";
      quote.textContent = text("引用到输入框", "Cite");
      quote.addEventListener("click", () => {
        const lines = [
          `[${statusLabel(status)}] ${record.data.title}`,
          record.data.decision ? `${text("结论", "Decision")}：${record.data.decision}` : "",
        ].filter(Boolean);
        void hive.composer.insert(lines.join("\n")).catch((err) => setError(err.message));
      });
      actions.append(quote);

      const historyBtn = document.createElement("button");
      historyBtn.type = "button";
      historyBtn.className = "btn";
      historyBtn.textContent = text("历史", "History");
      const historyList = document.createElement("ul");
      historyList.className = "history";
      historyList.hidden = true;
      historyBtn.addEventListener("click", async () => {
        if (!historyList.hidden) {
          historyList.hidden = true;
          return;
        }
        try {
          const page = await hive.records.history({
            resource: "decisions",
            id: record.id,
            limit: 10,
          });
          historyList.textContent = "";
          for (const item of page.records || []) {
            const row = document.createElement("li");
            row.textContent = `v${item.version} · ${item.actor.name} · ${item.action}${item.note ? ` — ${item.note}` : ""}`;
            historyList.append(row);
          }
          historyList.hidden = false;
        } catch (err) {
          setError(err.message);
        }
      });
      actions.append(historyBtn);

      if (ops.has("delete")) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn danger";
        del.textContent = text("删除", "Delete");
        del.addEventListener("click", () =>
          runAction({
            resource: "decisions",
            action: "delete",
            id: record.id,
            expectedVersion: record.version,
            clientMessageId: SuperHive.createClientMessageId("del"),
          }),
        );
        actions.append(del);
      }

      li.append(actions, historyList);
      list.append(li);
    }
  }

  async function loadAll() {
    setError("");
    const [page, roomMembers] = await Promise.all([
      hive.records.list({ resource: "decisions", limit: 50 }),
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
    const input = { title };
    const context = $("context-input").value.trim();
    const decision = $("decision-input").value.trim();
    const owner = $("owner-select").value || null;
    if (context) input.context = context;
    if (decision) input.decision = decision;
    if (owner) input.owner = owner;

    void runAction({
      resource: "decisions",
      action: "propose",
      input,
      clientMessageId: SuperHive.createClientMessageId("propose"),
    }).then(() => {
      $("title-input").value = "";
      $("context-input").value = "";
      $("decision-input").value = "";
      $("create-form").hidden = true;
    });
  });

  hive.events.on("context", (ctx) => {
    applyContext(ctx);
    void loadAll().catch((err) => setError(err.message));
  });

  hive.events.on("command", ({ name, args }) => {
    if (name !== "decide" || !ops.has("create")) return;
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
