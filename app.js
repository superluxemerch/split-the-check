(function () {
  "use strict";

  var P = window.ReceiptSplit;
  var STORE = "split-check-v1";
  var HINT_KEY = "split-check-ios-hint";
  var app = document.getElementById("app");
  var toastEl = document.getElementById("toast");
  var state = loadState() || defaultState();
  if (state.appVersion !== 4) state.appVersion = 4;
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e0) {}

  function uid(prefix) {
    return (prefix || "id") + Math.random().toString(36).slice(2, 9);
  }

  function defaultPeople() {
    var arr = [];
    for (var i = 1; i <= 11; i++) arr.push({ id: "p" + i, name: "P" + i });
    return arr;
  }

  function defaultState() {
    return {
      step: "start",
      people: defaultPeople(),
      items: [],
      tax: 0,
      tipPercent: 20,
      customTipAmount: false,
      tipAmount: 0,
      gratuityOnReceipt: false,
      receiptGrat: 0,
      venmo: "",
      ocrText: "",
      receiptSubtotal: null,
      selectedItemId: null,
      groups: [],
      totalsView: "person",
      selectedGroupId: null,
      selectedPersonId: null,
      receiptTotal: null,
      printedTotal: null,
      appVersion: 4
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.people) return null;
      return P.migrateState(s);
    } catch (e) {
      return null;
    }
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch (e) {}
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function moneyVal(n) {
    var v = Number(n);
    if (!isFinite(v)) return "";
    return v.toFixed(2);
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
  }

  function splitNow() {
    return P.computeSplit(state);
  }

  function itemsSubtotal() {
    var s = 0;
    for (var i = 0; i < state.items.length; i++) s += Number(state.items[i].price) || 0;
    return P.money(s);
  }

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function personName(id) {
    for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return state.people[i].name;
    return id;
  }

  function findGroup(id) {
    return P.findById(state.groups || [], id);
  }

  function personGroup(personId) {
    var groups = state.groups || [];
    for (var i = 0; i < groups.length; i++) {
      if ((groups[i].memberIds || []).indexOf(personId) !== -1) return groups[i];
    }
    return null;
  }

  function togglePersonInGroup(personId, groupId) {
    var already = false;
    var g = findGroup(groupId);
    if (g && (g.memberIds || []).indexOf(personId) !== -1) already = true;
    (state.groups || []).forEach(function (gr) {
      gr.memberIds = (gr.memberIds || []).filter(function (x) { return x !== personId; });
    });
    if (!already && g) {
      if (!g.memberIds) g.memberIds = [];
      g.memberIds.push(personId);
    }
  }

  function hasGroups() {
    return (state.groups || []).length > 0;
  }

  function useGroupView() {
    return hasGroups() && state.totalsView !== "person";
  }

  function totalWarningHtml(split) {
    if (!split || !split.totalMismatch || split.printedTotal == null) return "";
    return '<div class="warn-loud">This split is ' + P.formatMoney(split.grand) +
      ", but the receipt total was " + P.formatMoney(split.printedTotal) +
      ". Gratuity may be getting added twice. Set Receipt total to " +
      P.formatMoney(split.printedTotal) + " so the split matches the check.</div>";
  }

  function findPerson(id) {
    return P.findById(state.people || [], id);
  }

  function venmoPayUrl(amount, label) {
    var handle = (state.venmo || "").replace(/^@/, "").trim();
    if (!handle || !(amount > 0)) return "";
    return "https://venmo.com/?txn=pay&recipients=" + encodeURIComponent(handle) +
      "&amount=" + encodeURIComponent(Number(amount).toFixed(2)) +
      "&note=" + encodeURIComponent("Dinner" + (label ? " — " + label : ""));
  }

  function textButton(entity, phone, kind) {
    var label = entity.count ? entity.name + " (" + entity.count + ")" : entity.name;
    var body = P.buildSmsText(entity, {
      venmoUrl: venmoPayUrl(entity.total, label) || "",
      venmo: state.venmo || ""
    });
    var href = P.smsHref(body, phone || "");
    return '<a class="btn btn-text" href="' + esc(href) + '">Text</a>';
  }

  function assignedLabel(item) {
    var ids = item.assignedTo || [];
    if (!ids.length) return "Unassigned — tap, then tap a group or a name";
    var onlyPeople = true;
    for (var i = 0; i < ids.length; i++) {
      if (findGroup(ids[i])) { onlyPeople = false; break; }
    }
    if (onlyPeople && ids.length === state.people.length) return "Split across everyone";
    return ids.map(function (id) {
      var g = findGroup(id);
      if (g) return g.name + " (" + (g.memberIds || []).length + ")";
      return personName(id);
    }).join(", ");
  }

  /* ---------- guest results view from URL hash ---------- */
  function shareRows(split) {
    if (useGroupView()) {
      var rows = [];
      var groupedIds = {};
      (split.groups || []).forEach(function (g) {
        (g.memberIds || []).forEach(function (id) { groupedIds[String(id)] = true; });
        (g.members || []).forEach(function (m) { groupedIds[String(m.id)] = true; });
        if (g.total > 0 || g.itemTotal > 0) {
          rows.push({ n: g.count ? g.name + " (" + g.count + ")" : g.name, t: g.total });
        }
      });
      (split.solos || []).forEach(function (p) {
        if (groupedIds[String(p.id)]) return;
        if (p.total > 0 || p.itemTotal > 0) rows.push({ n: p.name, t: p.total });
      });
      return rows;
    }
    return (split.people || []).filter(function (p) { return p.total > 0 || p.itemTotal > 0; }).map(function (p) {
      return { n: p.name, t: p.total };
    });
  }

  function encodeResults(split) {
    var data = {
      v: 2,
      p: shareRows(split),
      u: split.unassigned.total > 0 ? split.unassigned.total : 0,
      s: split.subtotal,
      x: split.tax,
      i: split.tip,
      g: split.grand,
      m: state.venmo || ""
    };
    return btoa(unescape(encodeURIComponent(JSON.stringify(data))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodeResults(hash) {
    try {
      var raw = hash.replace(/^#r=/, "").replace(/-/g, "+").replace(/_/g, "/");
      while (raw.length % 4) raw += "=";
      return JSON.parse(decodeURIComponent(escape(atob(raw))));
    } catch (e) {
      return null;
    }
  }

  function resultsUrl() {
    var base = location.origin + location.pathname;
    return base + "#r=" + encodeResults(splitNow());
  }

  function venmoUrl(amount, name) {
    var handle = (state.venmo || "").replace(/^@/, "").trim();
    if (!handle) return null;
    var note = "Dinner" + (name ? " — " + name : "");
    return "https://venmo.com/?txn=pay&recipients=" + encodeURIComponent(handle) +
      "&amount=" + encodeURIComponent(Number(amount).toFixed(2)) +
      "&note=" + encodeURIComponent(note);
  }

  /* ---------- render ---------- */
  function stepsNav() {
    var labels = [
      ["start", "1 Snap"],
      ["review", "2 Review"],
      ["assign", "3 Assign"],
      ["totals", "4 Totals"]
    ];
    var order = { start: 0, review: 1, assign: 2, totals: 3 };
    var cur = order[state.step] || 0;
    return '<div class="app-header">' +
      '<div class="ver-label">v4</div>' +
      '<button type="button" class="btn btn-refresh" data-action="hard-refresh">Refresh / Update app</button>' +
      "</div>" +
      '<div class="steps">' + labels.map(function (l, i) {
      var cls = "step-tab" + (l[0] === state.step ? " on" : (i < cur ? " done" : ""));
      return '<button type="button" class="' + cls + '" data-action="goto" data-step="' + l[0] + '">' + l[1] + "</button>";
    }).join("") + "</div>";
  }

  function renderStart() {
    var ios = !localStorage.getItem(HINT_KEY) &&
      /iPhone|iPad|iPod/.test(navigator.userAgent) &&
      !window.navigator.standalone;
    var people = state.people.map(function (p) {
      var g = personGroup(p.id);
      var on = state.selectedPersonId === p.id || (state.selectedGroupId && g && g.id === state.selectedGroupId);
      var cls = "person-edit" + (g ? " in-group" : "") + (on ? " on" : "");
      return '<div class="' + cls + '" data-action="select-person" data-id="' + esc(p.id) + '">' +
        '<input type="text" data-field="pname" data-id="' + esc(p.id) + '" value="' + esc(p.name) + '" aria-label="Name">' +
        '<span class="gbadge">' + (g ? esc(g.name) : "Solo") + "</span>" +
        '<button type="button" class="rm" data-action="rm-person" data-id="' + esc(p.id) + '" aria-label="Remove">×</button>' +
        "</div>";
    }).join("");
    var groupChips = (state.groups || []).map(function (g) {
      var on = state.selectedGroupId === g.id;
      return '<div class="group-chip' + (on ? " on" : "") + '" data-action="select-group" data-id="' + esc(g.id) + '">' +
        '<input type="text" data-field="gname" data-id="' + esc(g.id) + '" value="' + esc(g.name) + '" aria-label="Group name">' +
        '<span class="gcount">' + (g.memberIds || []).length + "</span>" +
        '<button type="button" class="rm" data-action="rm-group" data-id="' + esc(g.id) + '" aria-label="Remove group">×</button>' +
      "</div>";
    }).join("");
    var groupHint = state.selectedGroupId
      ? "Tapping names for: " + (findGroup(state.selectedGroupId) || {}).name + ". Tap a name to add or ungroup."
      : (state.selectedPersonId
        ? "Tap a group to add " + personName(state.selectedPersonId) + "."
        : "Create a group, tap it, then tap people to add them. Or tap a person, then a group.");
    return stepsNav() +
      "<h1>Split the check</h1>" +
      '<p class="sub">One bill, ' + state.people.length + " people, 20% tip. Snap the receipt or enter items by hand.</p>" +
      (ios ? '<div class="ios-hint">Add this to your Home Screen: tap the Share button, then <b style="color:#fff">Add to Home Screen</b>.<button type="button" data-action="dismiss-hint" aria-label="Dismiss">×</button></div>' : "") +
      '<p class="lbl">Groups (optional)</p>' +
      '<div class="group-row">' + groupChips +
        '<button type="button" class="btn btn-ghost group-add" data-action="add-group">+ Group</button>' +
      "</div>" +
      '<p class="note">' + esc(groupHint) + "</p>" +
      '<p class="lbl">Who\'s here</p>' +
      '<div class="people-grid">' + people + "</div>" +
      '<button type="button" class="btn btn-ghost" data-action="add-person">+ Add a person</button>' +
      '<label class="btn btn-primary file-btn">Take photo of receipt' +
        '<input type="file" accept="image/*" capture="environment" data-action="ocr-file">' +
      "</label>" +
      '<label class="btn file-btn">Choose a photo' +
        '<input type="file" accept="image/*" data-action="ocr-file">' +
      "</label>" +
      '<button type="button" class="btn" data-action="manual">Enter items by hand</button>' +
      (state.items.length ? '<button type="button" class="btn btn-ghost" data-action="goto" data-step="review">Resume this check</button>' : "") +
      '<button type="button" class="btn btn-danger" data-action="reset">Start over</button>' +
      '<p class="ver">v4</p>';
  }

  function renderProgress(pct, msg) {
    return "<h1>Reading receipt…</h1>" +
      '<p class="sub center">' + esc(msg || "This can take a little while on a phone.") + "</p>" +
      '<div class="progress"><div class="bar"><i style="width:' + Math.round((pct || 0) * 100) + '%"></i></div></div>';
  }

  function renderReview() {
    var sub = itemsSubtotal();
    var split = splitNow();
    var warn = totalWarningHtml(split);
    if (state.receiptSubtotal != null && Math.abs(state.receiptSubtotal - sub) > 0.04) {
      warn += '<div class="warn">Items add up to ' + P.formatMoney(sub) +
        ", but the receipt subtotal was " + P.formatMoney(state.receiptSubtotal) +
        ". Fix any lines the scan missed before you assign.</div>";
    }
    var items = state.items.map(function (it) {
      var splitBtn = (it.qty && it.qty >= 2)
        ? '<button type="button" class="btn tiny" data-action="split-units" data-id="' + esc(it.id) +
          '">Split into ' + it.qty + " units (" + P.formatMoney(it.price / it.qty) + " each)</button>"
        : "";
      return '<div class="item">' +
        '<div class="item-row">' +
          '<input class="name" type="text" data-field="iname" data-id="' + esc(it.id) + '" value="' + esc(it.name) + '" aria-label="Item">' +
          '<input class="price" type="number" inputmode="decimal" step="0.01" data-field="iprice" data-id="' + esc(it.id) + '" value="' + moneyVal(it.price) + '" aria-label="Price">' +
          '<button type="button" class="icon-btn" data-action="rm-item" data-id="' + esc(it.id) + '" aria-label="Delete">×</button>' +
        "</div>" + splitBtn +
      "</div>";
    }).join("") || '<p class="note">No items yet. Add them below.</p>';

    return stepsNav() +
      "<h1>Review items</h1>" +
      '<p class="sub">Fix anything the scan got wrong, then continue.</p>' +
      warn +
      items +
      '<button type="button" class="btn btn-ghost" data-action="add-item">+ Add an item</button>' +
      '<div class="totals-card">' +
        '<div class="kv"><span class="muted">Items</span><span class="money" id="sub-display">' + P.formatMoney(sub) + "</span></div>" +
        '<label class="field"><span>Tax</span>' +
          '<input type="number" inputmode="decimal" step="0.01" data-field="tax" value="' + moneyVal(state.tax) + '">' +
        "</label>" +
        '<label class="field"><span>Receipt total</span>' +
          '<input type="number" inputmode="decimal" step="0.01" data-field="receipt-total" value="' +
            (state.receiptTotal != null && state.receiptTotal !== "" ? moneyVal(state.receiptTotal) : "") +
            '" placeholder="Printed total">' +
        "</label>" +
        '<p class="note">If this is set, the split matches this amount. Tax + tip/fees make up the difference from the items. Do not add 20% if the check already includes gratuity.</p>' +
        '<label class="toggle"><input type="checkbox" data-field="grat-on"' + (state.gratuityOnReceipt ? " checked" : "") + ">" +
          "Gratuity already on the receipt</label>" +
        (state.receiptTotal != null && state.receiptTotal !== ""
          ? ""
          : (state.gratuityOnReceipt
          ? '<label class="field"><span>Receipt gratuity</span><input type="number" inputmode="decimal" step="0.01" data-field="receipt-grat" value="' + moneyVal(state.receiptGrat) + '"></label>'
          : '<label class="toggle"><input type="checkbox" data-field="custom-tip"' + (state.customTipAmount ? " checked" : "") + ">Enter a tip amount instead of %</label>" +
            (state.customTipAmount
              ? '<label class="field"><span>Tip amount</span><input type="number" inputmode="decimal" step="0.01" data-field="tip-amount" value="' + moneyVal(state.tipAmount) + '"></label>'
              : '<label class="field"><span>Tip %</span><input type="number" inputmode="decimal" step="0.5" data-field="tip-pct" value="' + esc(state.tipPercent) + '"></label>'))) +
        '<div class="kv"><span class="muted">Tip / fees</span><span class="money" id="tip-display">' + P.formatMoney(split.tip) + "</span></div>" +
        '<div class="kv"><span>Grand total</span><span class="money" id="grand-display">' + P.formatMoney(split.grand) + "</span></div>" +
      "</div>" +
      (state.ocrText ? "<details><summary>Raw scan text</summary><div class=\"ocr-box\">" + esc(state.ocrText) + "</div></details>" : "") +
      '<button type="button" class="btn btn-primary" data-action="goto" data-step="assign">Assign items</button>';
  }

  function renderAssign() {
    var split = splitNow();
    var items = state.items.map(function (it) {
      var ids = it.assignedTo || [];
      var un = !ids.length;
      var sel = state.selectedItemId === it.id;
      var cls = "item" + (un ? " unassigned" : "") + (sel ? " selected" : "");
      return '<div class="' + cls + '" data-action="select-item" data-id="' + esc(it.id) + '">' +
        '<div class="item-row">' +
          "<div style=\"flex:1\"><strong>" + esc(it.name) + "</strong></div>" +
          '<div class="money" style="font-size:1.15rem">' + P.formatMoney(it.price) + "</div>" +
        "</div>" +
        '<div class="item-assigned' + (ids.length ? " has" : "") + '">' + assignedLabel(it) + "</div>" +
        '<button type="button" class="btn tiny" data-action="split-all" data-id="' + esc(it.id) + '">Split across everyone</button>' +
      "</div>";
    }).join("") || '<p class="note">Add items first.</p>';

    var selected = findItem(state.selectedItemId);
    var assigned = (selected && selected.assignedTo) || [];
    var groupChips = (state.groups || []).map(function (g) {
      var on = assigned.indexOf(g.id) !== -1;
      return '<button type="button" class="chip group' + (on ? " on" : "") + '" data-action="toggle-group" data-id="' + esc(g.id) + '">' +
        esc(g.name) + " (" + (g.memberIds || []).length + ")</button>";
    }).join("");
    var chips = state.people.map(function (p) {
      var on = assigned.indexOf(p.id) !== -1;
      return '<button type="button" class="chip' + (on ? " on" : "") + '" data-action="toggle-person" data-id="' + esc(p.id) + '">' + esc(p.name) + "</button>";
    }).join("");

    var bar = '<div class="people-bar">' +
      '<div class="hint">' + (selected ? "Tapping for: " + esc(selected.name) : "Tap an item, then tap a group or a name.") + "</div>" +
      (groupChips ? '<div class="chips" style="margin-bottom:8px">' + groupChips + "</div>" : "") +
      '<div class="chips">' + chips + "</div>" +
    "</div>";

    return stepsNav() +
      "<h1>Assign items</h1>" +
      (split.unassigned.total > 0
        ? '<div class="banner">Unassigned: ' + P.formatMoney(split.unassigned.total) + " (items + tax + tip share)</div>"
        : '<p class="note">All items are assigned.</p>') +
      items +
      '<button type="button" class="btn btn-primary" data-action="goto" data-step="totals">See totals</button>' +
      bar;
  }

  function renderTotals() {
    var split = splitNow();
    function venmoRequest(amount, label) {
      var handle = (state.venmo || "").replace(/^@/, "").trim();
      if (!handle || !(amount > 0)) return "";
      var url = "https://venmo.com/?txn=charge&recipients=" + encodeURIComponent(handle) +
        "&amount=" + encodeURIComponent(Number(amount).toFixed(2)) +
        "&note=" + encodeURIComponent("Dinner — " + label);
      return '<a class="btn btn-primary" style="margin-top:12px;text-decoration:none" href="' + esc(url) + '">Venmo request ' + P.formatMoney(amount) + "</a>";
    }

    function phoneField(field, id, phone) {
      return '<label class="field"><span>Phone (optional, for Text)</span>' +
        '<input type="tel" inputmode="tel" autocomplete="tel" data-field="' + field +
        '" data-id="' + esc(id) + '" value="' + esc(phone || "") + '" placeholder="4805551234"></label>';
    }

    function personCard(p, extraNote) {
      var src = findPerson(p.id) || {};
      if (p.total === 0 && p.itemTotal === 0) {
        return '<div class="person-card"><h2>' + esc(p.name) + '</h2><p class="note">Nothing assigned.</p></div>';
      }
      var lines = (p.lines || []).map(function (ln) {
        var tag = ln.split ? " (÷" + ln.among + ")" : "";
        return "<div><span>" + esc(ln.name) + tag + "</span><span>" + P.formatMoney(ln.share) + "</span></div>";
      }).join("");
      return '<div class="person-card">' +
        "<h2>" + esc(p.name) + "</h2>" +
        (extraNote ? '<p class="note">' + extraNote + "</p>" : "") +
        '<div class="lines">' + lines + "</div>" +
        '<div class="kv"><span class="muted">Items</span><span>' + P.formatMoney(p.itemTotal) + "</span></div>" +
        '<div class="kv"><span class="muted">Tax</span><span>' + P.formatMoney(p.taxShare) + "</span></div>" +
        '<div class="kv"><span class="muted">Tip / fees</span><span>' + P.formatMoney(p.tipShare) + "</span></div>" +
        '<div class="grand">' + P.formatMoney(p.total) + "</div>" +
        phoneField("pphone", p.id, src.phone) +
        textButton(p, src.phone) +
        venmoRequest(p.total, p.name) +
      "</div>";
    }

    function groupCard(g) {
      var src = findGroup(g.id) || {};
      var label = g.count ? g.name + " (" + g.count + ")" : g.name;
      if (g.total === 0 && g.itemTotal === 0) {
        return '<div class="person-card"><h2>' + esc(label) +
          '</h2><p class="note">Nothing assigned.</p></div>';
      }
      var memberLines = (g.members || []).map(function (m) {
        return "<div><span>" + esc(m.name) + "</span><span>" + P.formatMoney(m.total) + "</span></div>";
      }).join("");
      var itemLines = P.mergeLines(g.lines || []).map(function (ln) {
        var tag = ln.split && ln.among > 1 ? " (÷" + ln.among + ")" : "";
        return "<div><span>" + esc(ln.name) + tag + "</span><span>" + P.formatMoney(ln.share) + "</span></div>";
      }).join("");
      var names = (g.members || []).map(function (m) { return m.name; }).join(", ");
      return '<div class="person-card group-card">' +
        "<h2>" + esc(label) + "</h2>" +
        (names ? '<p class="note">' + esc(names) + "</p>" : '<p class="note">No people in this group yet.</p>') +
        (memberLines ? '<div class="lines">' + memberLines + "</div>" : "") +
        (itemLines ? '<div class="lines">' + itemLines + "</div>" : "") +
        '<div class="kv"><span class="muted">Items</span><span>' + P.formatMoney(g.itemTotal) + "</span></div>" +
        '<div class="kv"><span class="muted">Tax</span><span>' + P.formatMoney(g.taxShare) + "</span></div>" +
        '<div class="kv"><span class="muted">Tip / fees</span><span>' + P.formatMoney(g.tipShare) + "</span></div>" +
        '<div class="grand">' + P.formatMoney(g.total) + "</div>" +
        phoneField("gphone", g.id, src.phone) +
        textButton(g, src.phone) +
        venmoRequest(g.total, g.name) +
      "</div>";
    }

    var cards;
    if (useGroupView()) {
      var groupedIds = {};
      (split.groups || []).forEach(function (g) {
        (g.memberIds || []).forEach(function (id) { groupedIds[String(id)] = true; });
        (g.members || []).forEach(function (m) { groupedIds[String(m.id)] = true; });
      });
      cards = (split.groups || []).map(groupCard).join("") +
        (split.solos || []).filter(function (p) { return !groupedIds[String(p.id)]; }).map(function (p) { return personCard(p, "Not in a group"); }).join("");
    } else {
      cards = (split.people || []).map(function (p) { return personCard(p); }).join("");
    }

    var toggle = hasGroups()
      ? '<div class="view-toggle">' +
          '<button type="button" class="' + (useGroupView() ? "on" : "") + '" data-action="set-view" data-view="group">By group</button>' +
          '<button type="button" class="' + (useGroupView() ? "" : "on") + '" data-action="set-view" data-view="person">By person</button>' +
        "</div>"
      : "";

    var un = "";
    if (split.unassigned.total > 0) {
      un = '<div class="person-card" style="border-color:var(--red)">' +
        "<h2>Unassigned</h2>" +
        '<div class="grand">' + P.formatMoney(split.unassigned.total) + "</div>" +
        '<p class="note">Go back and assign these so the split is complete.</p></div>';
    }

    var url = resultsUrl();
    var qr = "https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=" + encodeURIComponent(url);

    return stepsNav() +
      "<h1>Everyone's totals</h1>" +
      totalWarningHtml(split) +
      toggle +
      '<div class="totals-card">' +
        '<div class="kv"><span class="muted">Subtotal</span><span>' + P.formatMoney(split.subtotal) + "</span></div>" +
        '<div class="kv"><span class="muted">Tax</span><span>' + P.formatMoney(split.tax) + "</span></div>" +
        '<div class="kv"><span class="muted">Tip' +
          (state.gratuityOnReceipt ? " (on receipt)" : (state.customTipAmount ? "" : " (" + state.tipPercent + "%)")) +
          "</span><span>" + P.formatMoney(split.tip) + "</span></div>" +
        '<div class="kv"><span>Grand total</span><span class="money" style="color:var(--amber);font-size:1.35rem">' + P.formatMoney(split.grand) + "</span></div>" +
      "</div>" +
      '<label class="field"><span>Your Venmo (optional, for pay links)</span>' +
        '<input type="text" data-field="venmo" value="' + esc(state.venmo) + '" placeholder="@yourname" autocomplete="off" autocapitalize="off">' +
      "</label>" +
      cards + un +
      '<button type="button" class="btn btn-primary" data-action="share">Copy / Share totals</button>' +
      '<p class="lbl">Guest link — they can scan to see what they owe</p>' +
      '<img class="qr" alt="QR code for this split" src="' + esc(qr) + '">' +
      '<button type="button" class="btn btn-ghost" data-action="copy-link">Copy guest link</button>' +
      '<p class="note">Assignment stays on this phone. The link shares the final amounts, not a live claim board.</p>' +
      '<button type="button" class="btn btn-ghost" data-action="goto" data-step="assign">Back to assign</button>';
  }

  function renderGuest(data) {
    var venmo = data.m || "";
    var cards = (data.p || []).map(function (p) {
      var v = venmo
        ? "https://venmo.com/?txn=pay&recipients=" + encodeURIComponent(String(venmo).replace(/^@/, "")) +
          "&amount=" + encodeURIComponent(Number(p.t).toFixed(2)) +
          "&note=" + encodeURIComponent("Dinner — " + p.n)
        : null;
      return '<div class="person-card guest">' +
        "<h2>" + esc(p.n) + "</h2>" +
        '<div class="grand">' + P.formatMoney(p.t) + "</div>" +
        (v ? '<a class="btn btn-primary" style="margin-top:12px;text-decoration:none" href="' + esc(v) + '">Pay on Venmo</a>' : "") +
      "</div>";
    }).join("");
    return '<div class="guest">' +
      "<h1>Check split</h1>" +
      '<div class="totals-card">' +
        '<div class="kv"><span class="muted">Subtotal</span><span>' + P.formatMoney(data.s) + "</span></div>" +
        '<div class="kv"><span class="muted">Tax</span><span>' + P.formatMoney(data.x) + "</span></div>" +
        '<div class="kv"><span class="muted">Tip</span><span>' + P.formatMoney(data.i) + "</span></div>" +
        '<div class="kv"><span>Grand</span><span class="money" style="color:var(--amber)">' + P.formatMoney(data.g) + "</span></div>" +
      "</div>" +
      cards +
      (data.u ? '<div class="person-card"><h2>Unassigned</h2><div class="grand">' + P.formatMoney(data.u) + "</div></div>" : "") +
      (venmo ? '<p class="note">Venmo: @' + esc(String(venmo).replace(/^@/, "")) + "</p>" : "") +
    "</div>";
  }

  function render() {
    if (location.hash.indexOf("#r=") === 0) {
      var data = decodeResults(location.hash);
      app.innerHTML = data ? renderGuest(data) : "<h1>Link didn't load</h1><p class='sub'>Ask for the totals to be shared again.</p>";
      document.body.style.paddingBottom = "";
      return;
    }
    var html;
    if (state.step === "review") html = renderReview();
    else if (state.step === "assign") html = renderAssign();
    else if (state.step === "totals") html = renderTotals();
    else html = renderStart();
    app.innerHTML = html;
    document.body.style.paddingBottom = "";
    if (state.step === "assign") {
      var bar = document.querySelector(".people-bar");
      document.body.style.paddingBottom = ((bar ? bar.offsetHeight : 160) + 16) + "px";
    }
  }

  function updateDerived() {
    var sub = document.getElementById("sub-display");
    var tip = document.getElementById("tip-display");
    var grand = document.getElementById("grand-display");
    if (sub || tip || grand) {
      var s = splitNow();
      if (sub) sub.textContent = P.formatMoney(itemsSubtotal());
      if (tip) tip.textContent = P.formatMoney(s.tip);
      if (grand) grand.textContent = P.formatMoney(s.grand);
    }
  }

  /* ---------- OCR ---------- */
  function downscale(img, max) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, max / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, cw, ch);
    return c;
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Couldn't open that image")); };
      img.src = url;
    });
  }

  function applyParse(parsed, rawText) {
    state.items = (parsed.items || []).map(function (it) {
      return {
        id: uid("it"),
        name: it.name,
        price: it.price,
        qty: it.qty || 1,
        assignedTo: []
      };
    });
    state.tax = parsed.tax || 0;
    state.receiptSubtotal = parsed.subtotal;
    state.ocrText = rawText || "";
    state.printedTotal = parsed.total != null ? parsed.total : null;
    if (parsed.total != null) {
      state.receiptTotal = parsed.total;
    }
    if (parsed.foundGrat) {
      state.gratuityOnReceipt = true;
      state.receiptGrat = parsed.gratuity || 0;
    } else if (parsed.total != null) {
      var itemSum = (parsed.items || []).reduce(function (s, it) { return s + (Number(it.price) || 0); }, 0);
      if (parsed.total > itemSum + (parsed.tax || 0) + 0.04) {
        state.gratuityOnReceipt = true;
        state.receiptGrat = P.money(parsed.total - itemSum - (parsed.tax || 0));
      }
    }
    state.selectedItemId = null;
    state.step = "review";
    save();
    render();
    if (!state.items.length) toast("Couldn't read line items — add them by hand");
  }

  async function runOcr(file) {
    if (!file) return;
    if (typeof Tesseract === "undefined") {
      toast("Scanner didn't load — check your connection");
      return;
    }
    state.step = "ocr";
    app.innerHTML = renderProgress(0.02, "Opening photo…");
    try {
      var img = await loadImage(file);
      var canvas = downscale(img, 1600);
      app.innerHTML = renderProgress(0.05, "Reading the receipt…");
      var worker = await Tesseract.createWorker("eng", 1, {
        logger: function (m) {
          if (m.status === "recognizing text") {
            app.innerHTML = renderProgress(m.progress, "Reading the receipt… " + Math.round(m.progress * 100) + "%");
          } else if (m.status) {
            app.innerHTML = renderProgress(0.08, "Preparing scanner…");
          }
        }
      });
      var result = await worker.recognize(canvas);
      await worker.terminate();
      var text = (result && result.data && result.data.text) || "";
      applyParse(P.parseReceipt(text), text);
    } catch (e) {
      state.step = "start";
      save();
      render();
      toast("Scan failed — enter items by hand");
    }
  }

  /* ---------- events ---------- */
  function onField(field, el, id) {
    var val = el.type === "checkbox" ? el.checked : el.value;
    if (field === "pname") {
      for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) state.people[i].name = val;
    } else if (field === "gname") {
      var g = findGroup(id); if (g) g.name = val;
    } else if (field === "iname") {
      var it = findItem(id); if (it) it.name = val;
    } else if (field === "iprice") {
      it = findItem(id); if (it) it.price = parseFloat(val) || 0;
      updateDerived();
    } else if (field === "tax") {
      state.tax = parseFloat(val) || 0;
      updateDerived();
    } else if (field === "tip-pct") {
      state.tipPercent = parseFloat(val) || 0;
      updateDerived();
    } else if (field === "tip-amount") {
      state.tipAmount = parseFloat(val) || 0;
      updateDerived();
    } else if (field === "receipt-grat") {
      state.receiptGrat = parseFloat(val) || 0;
      updateDerived();
    } else if (field === "receipt-total") {
      if (val === "" || val == null) state.receiptTotal = null;
      else {
        var rt = parseFloat(val);
        state.receiptTotal = isFinite(rt) ? rt : null;
      }
      updateDerived();
    } else if (field === "pphone") {
      var person = findPerson(id);
      if (person) person.phone = val;
    } else if (field === "gphone") {
      var grp = findGroup(id);
      if (grp) grp.phone = val;
    } else if (field === "venmo") {
      state.venmo = val;
    } else if (field === "grat-on") {
      state.gratuityOnReceipt = !!val;
      save(); render(); return;
    } else if (field === "custom-tip") {
      state.customTipAmount = !!val;
      save(); render(); return;
    }
    save();
  }

  function shareText() {
    return P.buildShareText(splitNow(), {
      venmo: state.venmo ? ("@" + String(state.venmo).replace(/^@/, "")) : "",
      tipPercent: state.customTipAmount || state.gratuityOnReceipt ? null : state.tipPercent,
      gratuityOnReceipt: state.gratuityOnReceipt,
      view: useGroupView() ? "group" : "person"
    });
  }

  async function doShare() {
    var text = shareText();
    if (navigator.share) {
      try {
        await navigator.share({ title: "Check split", text: text });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied totals");
    } catch (e) {
      window.prompt("Copy totals:", text);
    }
  }

  async function copyLink() {
    var url = resultsUrl();
    try {
      await navigator.clipboard.writeText(url);
      toast("Guest link copied");
    } catch (e) {
      window.prompt("Copy link:", url);
    }
  }

  app.addEventListener("click", function (e) {
    var t = e.target.closest("[data-action]");
    if (!t || t.tagName === "INPUT") return;
    var action = t.getAttribute("data-action");
    var id = t.getAttribute("data-id");
    if (action === "goto") {
      var step = t.getAttribute("data-step");
      if (step === "assign" && !state.items.length) { toast("Add items first"); return; }
      if (step === "totals" && !state.items.length) { toast("Add items first"); return; }
      state.step = step;
      save(); render();
    } else if (action === "manual") {
      if (!state.items.length) {
        state.items = [{ id: uid("it"), name: "", price: 0, qty: 1, assignedTo: [] }];
      }
      state.step = "review";
      save(); render();
    } else if (action === "add-person") {
      var n = state.people.length + 1;
      state.people.push({ id: uid("p"), name: "P" + n });
      save(); render();
    } else if (action === "rm-person") {
      if (state.people.length <= 1) { toast("Need at least one person"); return; }
      state.people = state.people.filter(function (p) { return p.id !== id; });
      (state.groups || []).forEach(function (gr) {
        gr.memberIds = (gr.memberIds || []).filter(function (x) { return x !== id; });
      });
      state.items.forEach(function (it) {
        it.assignedTo = (it.assignedTo || []).filter(function (x) { return x !== id; });
      });
      if (state.selectedPersonId === id) state.selectedPersonId = null;
      save(); render();
    } else if (action === "add-group") {
      var gn = (state.groups || []).length + 1;
      var nid = uid("g");
      if (!state.groups) state.groups = [];
      state.groups.push({ id: nid, name: "Group " + gn, memberIds: [] });
      state.selectedGroupId = nid;
      state.selectedPersonId = null;
      if (state.groups.length === 1) state.totalsView = "group";
      save(); render();
    } else if (action === "rm-group") {
      state.groups = (state.groups || []).filter(function (gr) { return gr.id !== id; });
      state.items.forEach(function (it) {
        it.assignedTo = (it.assignedTo || []).filter(function (x) { return x !== id; });
      });
      if (state.selectedGroupId === id) state.selectedGroupId = null;
      if (!state.groups.length && state.totalsView === "group") state.totalsView = "person";
      save(); render();
    } else if (action === "select-group") {
      if (e.target.closest("[data-action='rm-group']") || e.target.tagName === "INPUT") return;
      if (state.selectedPersonId) {
        togglePersonInGroup(state.selectedPersonId, id);
        state.selectedGroupId = id;
      } else {
        state.selectedGroupId = state.selectedGroupId === id ? null : id;
      }
      save(); render();
    } else if (action === "select-person") {
      if (e.target.closest("[data-action='rm-person']") || e.target.tagName === "INPUT") return;
      if (state.selectedGroupId) {
        togglePersonInGroup(id, state.selectedGroupId);
      } else {
        state.selectedPersonId = state.selectedPersonId === id ? null : id;
      }
      save(); render();
    } else if (action === "toggle-group") {
      var curG = findItem(state.selectedItemId);
      if (!curG) { toast("Tap an item first"); return; }
      var setG = curG.assignedTo || [];
      var idxG = setG.indexOf(id);
      if (idxG === -1) setG.push(id);
      else setG.splice(idxG, 1);
      curG.assignedTo = setG;
      save(); render();
    } else if (action === "set-view") {
      state.totalsView = t.getAttribute("data-view") === "person" ? "person" : "group";
      save(); render();
    } else if (action === "add-item") {
      state.items.push({ id: uid("it"), name: "", price: 0, qty: 1, assignedTo: [] });
      save(); render();
    } else if (action === "rm-item") {
      state.items = state.items.filter(function (it) { return it.id !== id; });
      if (state.selectedItemId === id) state.selectedItemId = null;
      save(); render();
    } else if (action === "split-units") {
      var item = findItem(id);
      if (!item) return;
      var units = P.splitIntoUnits(item);
      var next = [];
      state.items.forEach(function (it) {
        if (it.id !== id) next.push(it);
        else units.forEach(function (u) {
          next.push({ id: uid("it"), name: u.name, price: u.price, qty: 1, assignedTo: [] });
        });
      });
      state.items = next;
      save(); render();
    } else if (action === "select-item") {
      state.selectedItemId = (state.selectedItemId === id) ? null : id;
      render();
    } else if (action === "toggle-person") {
      var cur = findItem(state.selectedItemId);
      if (!cur) { toast("Tap an item first"); return; }
      var set = cur.assignedTo || [];
      var idx = set.indexOf(id);
      if (idx === -1) set.push(id);
      else set.splice(idx, 1);
      cur.assignedTo = set;
      save(); render();
    } else if (action === "split-all") {
      item = findItem(id);
      if (!item) return;
      item.assignedTo = state.people.map(function (p) { return p.id; });
      state.selectedItemId = id;
      save(); render();
    } else if (action === "share") {
      doShare();
    } else if (action === "copy-link") {
      copyLink();
    } else if (action === "reset") {
      if (confirm("Clear this check and start over?")) {
        state = defaultState();
        save(); render();
      }
    } else if (action === "dismiss-hint") {
      localStorage.setItem(HINT_KEY, "1");
      render();
    } else if (action === "hard-refresh") {
      hardRefresh();
    }
  });

  app.addEventListener("input", function (e) {
    var el = e.target;
    var field = el.getAttribute("data-field");
    if (!field) return;
    onField(field, el, el.getAttribute("data-id"));
  });

  app.addEventListener("change", function (e) {
    var el = e.target;
    if (el.matches('input[type=file][data-action="ocr-file"]')) {
      var file = el.files && el.files[0];
      el.value = "";
      runOcr(file);
      return;
    }
    var field = el.getAttribute("data-field");
    if (field) {
      onField(field, el, el.getAttribute("data-id"));
      if (field === "receipt-total") {
        save();
        render();
      }
    }
  });

  function hardRefresh() {
    var done = function () {
      var url = location.origin + location.pathname + "?v=4";
      if (location.hash) url += location.hash;
      location.replace(url);
    };
    var tasks = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      tasks.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      }));
    }
    if (window.caches && caches.keys) {
      tasks.push(caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }));
    }
    Promise.all(tasks).then(done).catch(done);
  }

  if (navigator.serviceWorker) {
    var reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (reloaded) return;
      if (sessionStorage.getItem("split-sw-reloaded-v4")) return;
      sessionStorage.setItem("split-sw-reloaded-v4", "1");
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker.register("sw.js?v=4").catch(function () {});
  }

  window.addEventListener("hashchange", render);
  render();
})();
