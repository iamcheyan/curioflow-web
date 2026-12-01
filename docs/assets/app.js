(() => {
  "use strict";
  const DATA_URL = "./data/library.json", STORAGE_KEY = "curioflow-static-library-v1";
  const $ = (s) => document.querySelector(s), list = $("#article-list"), search = $("#search"), dialog = $("#reader-dialog"), formDialog = $("#form-dialog");
  let published = { schema_version: 1, articles: [] }, library = structuredClone(published), captures = [], searchGeneration = 0, searchTimer = 0, indexWarning = "", showDraft = false, filterStatus = "all", filterTag = "", currentId = "", toastTimer = 0;
  const text = (v) => typeof v === "string" ? v : "", stamp = () => new Date().toISOString();
  function normalizeArticle(row, index) {
    row = row && typeof row === "object" ? row : {};
    const entries = (values, highlight) => Array.isArray(values) ? values.map((item) => {
      if (typeof item === "string") return highlight ? { text: item, note: "", created_at: "" } : { text: item, created_at: "" };
      return highlight ? { text: text(item && item.text), note: text(item && item.note), created_at: text(item && item.created_at) } : { text: text(item && item.text), created_at: text(item && item.created_at) };
    }).filter((item) => item.text) : [];
    return { id: text(row.id) || "article-" + index, title: text(row.title) || "未命名文章", url: text(row.url), source: text(row.source), published_at: text(row.published_at), saved_at: text(row.saved_at), read_state: row.read_state === "read" ? "read" : "unread", summary: text(row.summary), body: text(row.body), tags: Array.isArray(row.tags) ? row.tags.map(text).filter(Boolean) : [], highlights: entries(row.highlights, true), notes: entries(row.notes, false) };
  }
  function normalizeLibrary(input) {
    if (!input || typeof input !== "object" || !Array.isArray(input.articles)) throw new Error("需要包含 articles 数组。");
    return { schema_version: 1, updated_at: text(input.updated_at), articles: input.articles.map(normalizeArticle) };
  }
  function dirty() { return JSON.stringify(library) !== JSON.stringify(published); }
  function toast(message) {
    const node = $("#toast"); node.textContent = message; node.classList.add("visible"); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("visible"), 2800);
  }
  function save(message) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(library)); if (message) toast(message); render(); }
    catch (error) { toast("本机保存失败：" + (error.message || "存储空间不足")); }
  }
  function safeUrl(value) {
    try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; }
  }
  function date(value) {
    if (!value) return "未注明日期";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric" }).format(parsed);
  }
  const owner = window.curioflowOwner;
  const login = owner.loginUrl();
  if (login) { $("#owner-login").href = login; $("#owner-login").hidden = false; }
  $("#owner-logout").hidden = !owner.signedIn;
  const manualRows = () => (showDraft ? library : published).articles;
  const allRows = () => [...manualRows(), ...captures];
  const noteCount = (article) => article.notes.length + article.highlights.filter((item) => item.note).length;
  function tags() { return Array.from(new Set(manualRows().flatMap((article) => article.tags))).sort((a, b) => a.localeCompare(b, "zh-CN")); }
  function tagButton(tag, className) {
    const button = document.createElement("button"); button.type = "button"; button.className = className + (tag === filterTag ? " active" : ""); button.textContent = tag;
    button.addEventListener("click", () => { filterTag = filterTag === tag ? "" : tag; render(); }); return button;
  }
  function visible() {
    const needle = search.value.trim().toLocaleLowerCase();
    return allRows().filter((article) => {
      if (filterStatus !== "all" && article.read_state !== filterStatus) return false;
      if (filterTag && !article.tags.includes(filterTag)) return false;
      const haystack = [article.title, article.source, article.summary, article.body, article.tags.join(" "), article.notes.map((n) => n.text).join(" "), article.highlights.map((h) => h.text + " " + h.note).join(" ")].join(" ").toLocaleLowerCase();
      return !needle || haystack.includes(needle);
    }).sort((a, b) => {
      const newest = (b.saved_at || b.published_at).localeCompare(a.saved_at || a.published_at);
      const order = $("#sort-order").value;
      if (order === "source") return a.source.localeCompare(b.source, "zh-CN") || newest;
      return order === "oldest" ? -newest : newest;
    });
  }
  function render() {
    const articles = allRows(), unread = articles.filter((a) => a.read_state === "unread").length;
    $("#total-count").textContent = String(articles.length); $("#unread-count").textContent = String(unread); $("#note-count").textContent = String(articles.reduce((sum, a) => sum + noteCount(a), 0));
    $("#all-nav-count").textContent = String(articles.length); $("#unread-nav-count").textContent = String(unread); $("#read-nav-count").textContent = String(articles.length - unread);
    document.querySelectorAll("[data-status]").forEach((button) => button.classList.toggle("active", button.dataset.status === filterStatus));
    $("#tag-list").replaceChildren(...tags().map((tag) => tagButton(tag, "tag-chip")));
    const rows = visible(); list.replaceChildren();
    rows.forEach((article) => {
      const row = document.createElement("article"); row.className = "article-row";
      const time = document.createElement("time"); time.className = "article-date"; time.textContent = date(article.saved_at || article.published_at);
      const main = document.createElement("div"); main.className = "article-main";
      const kicker = document.createElement("div"); kicker.className = "article-kicker";
      const dot = document.createElement("i"); dot.className = "status-dot" + (article.read_state === "read" ? " read" : "");
      const source = document.createElement("span"); source.textContent = article.source || "未分类来源"; kicker.append(dot, source);
      const title = document.createElement(article.capture ? "a" : "button"); title.className = "article-title"; title.textContent = article.title;
      if (article.capture) title.href = `./article.html?id=${article.id}`;
      else { title.type = "button"; title.addEventListener("click", () => openArticle(article.id)); }
      main.append(kicker, title);
      if (article.summary) { const summary = document.createElement("p"); summary.className = "article-summary"; summary.textContent = article.summary; main.append(summary); }
      const foot = document.createElement("div"); foot.className = "article-foot";
      const group = document.createElement("div"); group.className = "article-tags"; article.tags.forEach((tag) => group.append(tagButton(tag, "article-tag")));
      const count = document.createElement("span"); count.className = "article-note-count"; count.textContent = article.capture ? "扩展收藏" : noteCount(article) ? noteCount(article) + " 条笔记" : "";
      foot.append(group, count); main.append(foot); row.append(time, main); list.append(row);
    });
    $("#empty-state").hidden = rows.length > 0; list.hidden = rows.length === 0;
    $("#empty-title").textContent = articles.length ? "没有找到文章" : "档案还空着";
    $("#empty-copy").textContent = articles.length ? "试试其他关键词，或清除筛选。" : "添加一篇文章，或者导入 JSON 档案。";
    $("#result-count").textContent = rows.length + " / " + articles.length + " 篇";
    $("#draft-notice").hidden = !showDraft && !dirty();
    $("#draft-label").textContent = showDraft ? "正在查看本机草稿，可能与公开档案不同。" : "此浏览器有未发布的草稿。";
    $("#draft-switch").textContent = showDraft ? "返回公开档案" : "查看本机草稿";
    $("#sync-state").textContent = indexWarning || (showDraft ? "本机草稿" : "已载入 GitHub 档案");
    $("#active-filters").replaceChildren(); if (filterTag) $("#active-filters").append(tagButton(filterTag, "tag-chip"));
  }
  const current = () => manualRows().find((article) => article.id === currentId);
  function openArticle(id) {
    currentId = id; const article = current(); if (!article) return;
    $("#reader-meta").textContent = [article.source, date(article.published_at || article.saved_at)].filter(Boolean).join(" · ");
    $("#reader-title").textContent = article.title; $("#reader-summary").textContent = article.summary; $("#reader-summary").hidden = !article.summary; $("#reader-body").textContent = article.body;
    const saved = published.articles.find((row) => row.id === id);
    const readerLogin = $("#reader-login");
    const target = saved && owner.loginUrl({ kind: "manual", id });
    readerLogin.hidden = !target;
    if (target) readerLogin.href = target; else readerLogin.removeAttribute("href");
    owner.mount($("#reader-owner"), saved && { ...saved, kind: "manual" }, (action) => {
      // Update the current view immediately; GitHub is the source of truth on reload.
      if (action === "delete") {
        published.articles = published.articles.filter((row) => row.id !== id);
        library.articles = library.articles.filter((row) => row.id !== id);
        if (currentId === id && dialog.open) dialog.close();
        toast("已从档案删除。");
      } else {
        for (const row of [...published.articles, ...library.articles]) if (row.id === id) row.read_state = action;
      }
      if (localStorageSafe()) save(); else render();
    });
    const link = $("#reader-link"), href = safeUrl(article.url); link.href = href || "#"; link.textContent = href ? "打开原文 ↗" : ""; link.hidden = !href;
    $("#note-input").value = ""; renderAnnotations(article); dialog.showModal();
  }
  function localStorageSafe() {
    try { return localStorage.getItem(STORAGE_KEY) !== null; } catch { return false; }
  }
  function renderAnnotations(article) {
    const root = $("#annotation-list"); root.replaceChildren();
    article.highlights.forEach((item) => {
      const entry = document.createElement("div"); entry.className = "highlight-entry";
      const quote = document.createElement("p"); quote.textContent = "“" + item.text + "”"; entry.append(quote);
      if (item.note) { const note = document.createElement("small"); note.textContent = item.note; entry.append(note); } root.append(entry);
    });
    article.notes.forEach((item) => { const entry = document.createElement("div"); entry.className = "note-entry"; entry.textContent = item.text; if (item.created_at) { const when = document.createElement("small"); when.textContent = date(item.created_at); entry.append(when); } root.append(entry); });
    if (!root.childElementCount) { const empty = document.createElement("p"); empty.textContent = "还没有划线或旁注。"; root.append(empty); }
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify({ ...library, updated_at: stamp() }, null, 2) + "\n"], { type: "application/json" }), url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "library.json"; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("已导出。替换 docs/data/library.json 并 push 后，其他设备才能看到。");
  }
  async function importJson(file) {
    try { library = normalizeLibrary(JSON.parse(await file.text())); showDraft = true; save("JSON 已载入本机草稿。"); }
    catch (error) { toast("导入失败：" + (error.message || "JSON 无法读取")); }
  }
  function addArticle(event) {
    event.preventDefault(); const values = new FormData(event.currentTarget), title = text(values.get("title")).trim(), url = text(values.get("url")).trim();
    if (!title) return; if (url && !safeUrl(url)) { toast("链接必须以 http:// 或 https:// 开头。"); return; }
    library.articles.unshift({ id: "article-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7), title, url, source: text(values.get("source")).trim(), published_at: "", saved_at: stamp(), read_state: "unread", summary: text(values.get("summary")).trim(), body: text(values.get("body")).trim(), tags: text(values.get("tags")).split(/[，,]/).map((tag) => tag.trim()).filter(Boolean), highlights: [], notes: [] });
    showDraft = true; event.currentTarget.reset(); formDialog.close(); save("文章已存入本机 JSON 草稿。");
  }
  async function getJson(url, signal) {
    const response = await fetch(url, { cache: "no-store", signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }
  let bodySearch;
  function updateSearch() {
    clearTimeout(searchTimer);
    bodySearch?.abort();
    const generation = ++searchGeneration;
    $("#search-state").textContent = "";
    render();
    if (!search.value.trim()) return;
    searchTimer = setTimeout(async () => {
      const controller = new AbortController(); bodySearch = controller;
      const queue = captures.filter((row) => !row.bodyLoaded);
      if (!queue.length) return;
      let failures = 0;
      $("#search-state").textContent = "正在搜索收藏正文…";
      await Promise.all(Array.from({ length: Math.min(5, queue.length) }, async () => {
        while (queue.length && !controller.signal.aborted) {
          const row = queue.shift();
          try {
            const article = await getJson(`./articles/${row.id}.json`, controller.signal);
            if (article.id !== row.id || typeof article.content !== "string") throw new Error("Invalid capture");
            row.body = article.content; row.bodyLoaded = true;
          } catch { failures++; }
        }
      }));
      if (generation !== searchGeneration) return;
      $("#search-state").textContent = failures ? "部分收藏正文暂时无法搜索。" : "";
      render();
    }, 250);
  }
  search.addEventListener("input", updateSearch);
  $("#sort-order").addEventListener("change", render);
  document.querySelectorAll("[data-status]").forEach((button) => button.addEventListener("click", () => { filterStatus = button.dataset.status; render(); }));
  $("#add-button").addEventListener("click", () => formDialog.showModal()); $("#empty-add").addEventListener("click", () => formDialog.showModal());
  $("#form-close").addEventListener("click", () => formDialog.close()); $("#form-cancel").addEventListener("click", () => formDialog.close()); $("#article-form").addEventListener("submit", addArticle);
  $("#export-button").addEventListener("click", exportJson); $("#import-button").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", (event) => { const file = event.target.files[0]; if (file) importJson(file); event.target.value = ""; });
  $("#draft-switch").addEventListener("click", () => { showDraft = !showDraft; filterTag = ""; render(); });
  function draftArticle(article) {
    let draft = library.articles.find((row) => row.id === article.id);
    if (!draft) { draft = structuredClone(article); library.articles.unshift(draft); }
    showDraft = true;
    return draft;
  }
  $("#reset-button").addEventListener("click", () => {
    if (!confirm("丢弃本机草稿并重新读取 GitHub 上发布的 JSON？")) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch { toast("无法清除浏览器草稿。"); return; }
    library = structuredClone(published); showDraft = false; filterStatus = "all"; filterTag = ""; search.value = ""; render();
    void start();
  });
  $("#note-button").addEventListener("click", () => {
    const article = current(), note = $("#note-input").value.trim(); if (!article || !note) return;
    const draft = draftArticle(article);
    draft.notes.push({ text: note, created_at: stamp() }); $("#note-input").value = ""; renderAnnotations(draft); save("旁注已保存到本机草稿。");
  });
  $("#highlight-button").addEventListener("click", () => {
    const article = current(), selection = window.getSelection(), quote = selection ? selection.toString().trim() : "";
    if (!article || !quote || !selection.anchorNode || !$("#reader-body").contains(selection.anchorNode)) { $("#selection-hint").textContent = "请先选中正文里的文字，再保存划线。"; return; }
    const draft = draftArticle(article);
    draft.highlights.push({ text: quote, note: $("#note-input").value.trim(), created_at: stamp() }); $("#note-input").value = ""; selection.removeAllRanges(); renderAnnotations(draft); save("划线已保存到本机草稿。");
  });
  async function start(openLinkedArticle = false) {
    const [manual, automatic] = await Promise.allSettled([getJson(DATA_URL).then(normalizeLibrary), getJson("./articles/index.json").then((data) => {
      if (data.version !== 1 || !Array.isArray(data.articles)) throw new Error("Invalid article index");
      return data.articles.filter((row) => /^[0-9a-f]{12}$/.test(row?.id || "")).map((row) => ({
        ...normalizeArticle({ id: row.id, url: row.url, title: row.title, source: row.source, summary: row.excerpt, saved_at: row.savedAt, read_state: row.read_state }),
        capture: true, bodyLoaded: false
      }));
    })]);
    indexWarning = "";
    if (manual.status === "fulfilled") { published = manual.value; library = structuredClone(published); }
    else indexWarning = "手工档案暂时无法载入";
    if (automatic.status === "fulfilled") captures = automatic.value;
    else indexWarning = indexWarning ? "档案暂时无法载入" : "扩展收藏暂时无法载入";
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) library = normalizeLibrary(JSON.parse(saved));
    } catch { toast("浏览器草稿无法读取，显示已发布版本。"); }
    updateSearch();
    if (openLinkedArticle) {
      const params = new URLSearchParams(location.search);
      const id = params.get("id");
      if (params.get("kind") === "manual" && /^[a-zA-Z0-9_-]{1,128}$/.test(id || "")) openArticle(id);
    }
  }
  start(true);
})();
