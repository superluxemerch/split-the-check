/* Receipt parser + split math. Works in the browser and in Node. */
(function (root) {
  "use strict";

  function money(n) {
    if (!isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  }

  function toCents(n) {
    return Math.round((Number(n) || 0) * 100);
  }

  function fromCents(c) {
    return (c || 0) / 100;
  }

  function cleanLine(s) {
    return String(s || "")
      .replace(/\t/g, " ")
      .replace(/[|]/g, " ")
      .replace(/[–—]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parsePriceToken(raw) {
    if (!raw) return null;
    var t = String(raw).trim();
    t = t.replace(/[\$€£¥]/g, "").replace(/\s+/g, "");
    t = t.replace(/[^\d.,\-()]/g, "");
    if (!t) return null;
    var neg = /^\(.*\)$/.test(t) || t.indexOf("-") !== -1;
    t = t.replace(/[()]/g, "").replace(/-/g, "");
    if (!t) return null;
    if (t.indexOf(",") !== -1 && t.indexOf(".") !== -1) {
      if (t.lastIndexOf(",") > t.lastIndexOf(".")) {
        t = t.replace(/\./g, "").replace(",", ".");
      } else {
        t = t.replace(/,/g, "");
      }
    } else if (t.indexOf(",") !== -1 && /\d,\d{2}$/.test(t)) {
      t = t.replace(",", ".");
    } else {
      t = t.replace(/,/g, "");
    }
    var n = parseFloat(t);
    if (!isFinite(n)) return null;
    if (n > 9999) return null;
    return neg ? -n : n;
  }

  function trailingPrice(line) {
    var s = cleanLine(line);
    var m = s.match(/(-?\$?\s*\d{1,4}(?:[,.]\d{3})*[,.]\d{2}|-?\$?\s*\d{1,4}\.\d{2}|\(\s*\$?\s*\d+[.,]\d{2}\s*\))\s*%?\s*$/);
    if (!m) return null;
    var price = parsePriceToken(m[1]);
    if (price === null) return null;
    var name = cleanLine(s.slice(0, s.length - m[0].length).replace(/[\.\-:]+\s*$/, ""));
    return { name: name, price: price, raw: s };
  }

  function classifyName(name) {
    var n = cleanLine(name).toLowerCase();
    n = n.replace(/[:#*\-]+/g, " ").replace(/\s+/g, " ").trim();
    // Common OCR confusions on receipt keywords
    n = n.replace(/t0tal/g, "total").replace(/tota1/g, "total").replace(/totai/g, "total").replace(/\btotl\b/g, "total");
    n = n.replace(/gratulty/g, "gratuity").replace(/gratu1ty/g, "gratuity").replace(/\btlp\b/g, "tip").replace(/\btyp\b/g, "tip");
    n = n.replace(/5ub\s*tot/g, "sub tot").replace(/s[uv]b\s*tota1/g, "sub total").replace(/sub\s*tota1/g, "sub total");
    if (!n) return "ignore";

    if (/\b(suggested|tip\s*guide|grat(?:uity)?\s*guide|you\s*may|tip\s*options?|gratuity\s*guide)\b/.test(n)) return "ignore";
    // Tip-guide tables like "18% 20% 25%" — not an actual charge
    if ((n.match(/\d{1,2}\s*%/g) || []).length >= 2) return "ignore";

    if (/^(visa|mc|mastercard|amex|american express|discover|credit(\s*card)?|debit|cash|change|payment|paid|auth(orization|\s*code)?|approved|gift\s*card|card)\b/.test(n)) return "ignore";
    if (/\b(auth(orization|\s*code)?|card\s*(no|num|#)|acct\s*#)\b/.test(n)) return "ignore";
    if (/^(thank|thanks|server|table|guests?|party\s*(of|size)|opened|closed|copy|merchant|customer|invoice|check\s*#|chk|folio|room|tel|phone|www|http|address)\b/.test(n)) return "ignore";
    if (/^(tip\s*them|survey|feedback|wifi|password)\b/.test(n)) return "ignore";

    if (/\b(auto[\s\-]*grat(?:uity)?|gratuity|grat(?:uity)?\s*\d{1,2}\s*%|service\s*(charge|fee|chg)|svc\s*(charge|chg|fee)|service\s*included|tip\s*(added|included)|\btip\b)\b/.test(n)) {
      if (/suggested/.test(n)) return "ignore";
      // A lone "tip" on a tip-guide header without "added/included/grat" and without a later amount is handled by ignore tables
      if (/^tip$/.test(n)) return "gratuity";
      if (/\btip\b/.test(n) && !/grat|auto|added|included|service/.test(n) && /\d{1,2}\s*%/.test(n) && !/\d+[.,]\d{2}/.test(name)) return "ignore";
      return "gratuity";
    }
    if (/^(sales\s*)?tax(\s*\d+(\.\d+)?\s*%)?$/.test(n) || /^(vat|gst|hst|pst)$/.test(n) || /^tax(\s+\d|$)/.test(n) || /\b(sales\s*tax|tax\s*amount)\b/.test(n)) return "tax";
    if (/^(sub\s*total|subtotal|food(\s*(&|and)\s*bev(erage)?)?|merchandise|net\s*sales)$/.test(n) || /\bsub[\s\-]*total\b/.test(n)) return "subtotal";
    if (/^\d{1,2}\s*%$/.test(n)) return "gratuity";
    if (/\b(grand\s*)?total\b/.test(n) && !/sub[\s\-]*total|subtotal/.test(n)) return "total";
    if (/\b(amount\s*(due|paid)|amt\s*due|balance(\s*due)?|order\s*total|check\s*total|to\s*pay|please\s*pay)\b/.test(n)) return "total";

    return "item";
  }

  function extractPricedLine(line) {
    var s = cleanLine(line);
    var trail = trailingPrice(s);
    if (trail) return trail;
    var m = s.match(/^(-?\$?\s*\d{1,4}(?:[,.]\d{3})*[,.]\d{2})\s+(.+)$/);
    if (m) {
      var price = parsePriceToken(m[1]);
      if (price !== null) return { name: cleanLine(m[2]), price: price, raw: s };
    }
    m = s.match(/^(-?\$?\s*\d{1,4}(?:[,.]\d{3})*[,.]\d{2})$/);
    if (m) {
      price = parsePriceToken(m[1]);
      if (price !== null) return { name: "", price: price, raw: s };
    }
    return null;
  }

  function normalizeReceiptLines(text) {
    var raw = String(text || "").split(/\r?\n/);
    var out = [];
    var pending = null;
    var i, line, priced, kind, merged;
    for (i = 0; i < raw.length; i++) {
      line = cleanLine(raw[i]);
      if (!line || /^[\-=*_~.]{3,}$/.test(line)) continue;
      priced = extractPricedLine(line);
      if (pending) {
        if (priced && !priced.name) {
          out.push(pending + " " + priced.price.toFixed(2));
          pending = null;
          continue;
        }
        if (priced && classifyName(priced.name) === "item" && !/[a-zA-Z]/.test(priced.name)) {
          out.push(pending + " " + priced.price.toFixed(2));
          pending = null;
          continue;
        }
        out.push(pending);
        pending = null;
      }
      if (!priced) {
        kind = classifyName(line);
        if (kind === "tax" || kind === "gratuity" || kind === "subtotal" || kind === "total") {
          pending = line;
          continue;
        }
      }
      out.push(line);
    }
    if (pending) out.push(pending);
    return out;
  }

  function parseQtyName(name) {
    var n = cleanLine(name);
    var m = n.match(/^(\d{1,2})\s*[xX×]\s+(.+)$/);
    if (m) return { qty: parseInt(m[1], 10), name: cleanLine(m[2]) };
    m = n.match(/^(\d{1,2})\s+([A-Za-z].+)$/);
    if (m) {
      var q = parseInt(m[1], 10);
      if (q >= 2 && q <= 20) return { qty: q, name: cleanLine(m[2]) };
    }
    return { qty: 1, name: n };
  }

  function parseReceipt(text) {
    var lines = normalizeReceiptLines(text);
    var items = [];
    var tax = 0;
    var gratuity = 0;
    var subtotal = null;
    var total = null;
    var foundTax = false;
    var foundGrat = false;
    var rawLines = [];

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = cleanLine(raw);
      if (!line) continue;
      if (/^[\-=*_~.]{3,}$/.test(line)) continue;

      var parsed = extractPricedLine(line);
      if (!parsed) {
        rawLines.push({ line: line, kind: "text" });
        continue;
      }

      var kind = classifyName(parsed.name);
      rawLines.push({ line: line, kind: kind, name: parsed.name, price: parsed.price });

      if (kind === "ignore") continue;
      if (kind === "tax") {
        if (parsed.price > 0) {
          tax += parsed.price;
          foundTax = true;
        }
        continue;
      }
      if (kind === "gratuity") {
        if (parsed.price > 0) {
          gratuity += parsed.price;
          foundGrat = true;
        }
        continue;
      }
      if (kind === "subtotal") {
        subtotal = parsed.price;
        continue;
      }
      if (kind === "total") {
        total = parsed.price;
        continue;
      }
      if (kind === "item" && parsed.price !== 0 && parsed.name) {
        // Second-chance: never let a summary/tender line become an item,
        // even if OCR added junk around the label.
        if (looksLikeSummary(parsed.name)) {
          var recovered = classifyName(parsed.name);
          if (recovered === "item") {
            if (/\b(service|grat|tip)\b/i.test(parsed.name)) recovered = "gratuity";
            else recovered = "ignore";
          }
          rawLines[rawLines.length - 1].kind = recovered;
          if (recovered === "tax" && parsed.price > 0) { tax += parsed.price; foundTax = true; }
          else if (recovered === "gratuity" && parsed.price > 0) { gratuity += parsed.price; foundGrat = true; }
          else if (recovered === "subtotal") subtotal = parsed.price;
          else if (recovered === "total") total = parsed.price;
          continue;
        }
        var qn = parseQtyName(parsed.name);
        var itemName = qn.qty > 1 ? qn.qty + " " + qn.name : qn.name;
        var last = items.length ? items[items.length - 1] : null;
        // Consecutive identical lines are almost always an OCR double-read.
        if (last && last.name === itemName && last.price === money(parsed.price)) {
          rawLines[rawLines.length - 1].kind = "duplicate";
          continue;
        }
        items.push({
          name: itemName,
          price: money(parsed.price),
          qty: qn.qty
        });
      }
    }

    var rec = reconcileItems(items, {
      subtotal: subtotal === null ? null : money(subtotal),
      tax: money(tax),
      gratuity: money(gratuity),
      total: total === null ? null : money(total)
    });
    items = rec.items;

    return {
      items: items,
      tax: money(tax),
      gratuity: money(gratuity),
      subtotal: subtotal === null ? null : money(subtotal),
      total: total === null ? null : money(total),
      foundTax: foundTax,
      foundGrat: foundGrat,
      rawLines: rawLines,
      itemSum: rec.itemSum,
      subtotalMismatch: rec.mismatch,
      gap: rec.gap,
      suspects: rec.suspects
    };
  }

  function looksLikeSummary(name) {
    var n = cleanLine(name).toLowerCase();
    n = n.replace(/[:#*\-]+/g, " ").replace(/\s+/g, " ").trim();
    n = n.replace(/t0tal/g, "total").replace(/tota1/g, "total").replace(/totai/g, "total");
    n = n.replace(/gratulty/g, "gratuity").replace(/\btlp\b/g, "tip");
    if (!n) return true;
    if (classifyName(n) !== "item") return true;
    return /\b(sub\s*total|subtotal|sales\s*tax|\btax\b|gratuity|\bgrat\b|\btip\b|service\s*(charge|fee|chg)?|\btotal\b|amount\s*due|amt\s*due|balance|\bvisa\b|mastercard|\bamex\b|discover|\bauth\b|\bcash\b|\bchange\b|gift\s*card|amount\s*paid)\b/.test(n);
  }

  function reconcileItems(items, totals) {
    totals = totals || {};
    var list = (items || []).slice();
    var suspects = [];
    var dropped = [];
    var printedSub = totals.subtotal != null ? money(totals.subtotal) : null;
    var printedTax = totals.tax != null ? money(totals.tax) : null;
    var printedGrat = totals.gratuity != null ? money(totals.gratuity) : null;
    var printedTotal = totals.total != null ? money(totals.total) : null;

    function itemSumOf(arr) {
      var s = 0;
      for (var i = 0; i < arr.length; i++) s += Number(arr[i].price) || 0;
      return money(s);
    }

    // Drop items that are clearly the tax / tip / total / subtotal line with a garbled name.
    var kept = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var price = money(it.price);
      var reason = "";
      if (printedTotal != null && Math.abs(price - printedTotal) < 0.02) reason = "matches printed total";
      else if (printedSub != null && list.length > 1 && Math.abs(price - printedSub) < 0.02) reason = "matches printed subtotal";
      else if (printedTax != null && printedTax > 0 && Math.abs(price - printedTax) < 0.02) reason = "matches tax";
      else if (printedGrat != null && printedGrat > 0 && Math.abs(price - printedGrat) < 0.02) reason = "matches tip/gratuity";
      else if (looksLikeSummary(it.name)) reason = "looks like a tax/tip/total line";
      if (reason) {
        dropped.push({ name: it.name, price: price, reason: reason });
      } else {
        kept.push(it);
      }
    }
    list = kept;

    var itemSum = itemSumOf(list);
    var expectedSub = printedSub;
    if (expectedSub == null && printedTotal != null && printedGrat != null) {
      expectedSub = money(printedTotal - (printedTax || 0) - printedGrat);
    }
    var gap = expectedSub != null ? money(itemSum - expectedSub) : 0;
    var mismatch = expectedSub != null && Math.abs(gap) > 0.04;

    if (mismatch) {
      for (i = 0; i < list.length; i++) {
        if (Math.abs(money(list[i].price) - Math.abs(gap)) < 0.02) {
          suspects.push({ name: list[i].name, price: money(list[i].price), reason: "equals the " + formatMoney(Math.abs(gap)) + " gap vs. the receipt subtotal" });
        }
      }
    }
    return {
      items: list,
      itemSum: itemSum,
      expectedSubtotal: expectedSub,
      gap: gap,
      mismatch: mismatch,
      suspects: suspects,
      dropped: dropped
    };
  }

  function largestRemainder(entries, targetCents) {
    var rows = entries.map(function (e) {
      var cents = (e.exact || 0) * 100;
      var floor = Math.floor(cents + 1e-8);
      return { key: e.key, floor: floor, rem: cents - floor };
    });
    var sum = 0;
    for (var i = 0; i < rows.length; i++) sum += rows[i].floor;
    var need = targetCents - sum;
    var desc = rows.slice().sort(function (a, b) { return b.rem - a.rem || a.key.localeCompare(b.key); });
    var adj = {};
    for (i = 0; i < rows.length; i++) adj[rows[i].key] = rows[i].floor;
    if (need > 0) {
      for (i = 0; i < need; i++) adj[desc[i % desc.length].key] += 1;
    } else if (need < 0) {
      var asc = rows.slice().sort(function (a, b) { return a.rem - b.rem || a.key.localeCompare(b.key); });
      var left = -need;
      for (i = 0; i < asc.length && left > 0; i++) {
        if (adj[asc[i].key] > 0) {
          adj[asc[i].key] -= 1;
          left--;
        }
      }
    }
    return adj;
  }


  function findById(list, id) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }

  function optionalMoney(v) {
    if (v == null || v === "") return null;
    var n = Number(v);
    if (!isFinite(n)) return null;
    return money(n);
  }

  var APP_VERSION = 5;

  function migrateState(s) {
    if (!s || typeof s !== "object") return s;
    if (!Array.isArray(s.groups)) s.groups = [];
    for (var i = 0; i < s.groups.length; i++) {
      if (!s.groups[i].memberIds || !Array.isArray(s.groups[i].memberIds)) s.groups[i].memberIds = [];
    }
    if (s.totalsView !== "group" && s.totalsView !== "person") {
      s.totalsView = s.groups.length ? "group" : "person";
    }
    if (s.selectedGroupId === undefined) s.selectedGroupId = null;
    if (s.selectedPersonId === undefined) s.selectedPersonId = null;
    if (s.receiptTotal === undefined) s.receiptTotal = null;
    if (s.printedTotal === undefined) s.printedTotal = null;

    var ver = parseInt(s.appVersion, 10);
    if (!isFinite(ver)) ver = 0;

    if (ver < 4) {
      // Keep items/people/groups/assignments. Re-run improved OCR on saved
      // scan text if we never stored a printed total (v2/v3 gap).
      var hasPrinted = optionalMoney(s.printedTotal) != null || optionalMoney(s.receiptTotal) != null;
      if (!hasPrinted && s.ocrText) {
        var parsed = parseReceipt(s.ocrText);
        if (parsed.total != null) s.printedTotal = parsed.total;
        if (parsed.foundTax && !(Number(s.tax) > 0)) s.tax = parsed.tax;
        if (parsed.foundGrat) {
          s.gratuityOnReceipt = true;
          s.receiptGrat = parsed.gratuity || 0;
        }
        if (parsed.subtotal != null && s.receiptSubtotal == null) s.receiptSubtotal = parsed.subtotal;
      }
      var printed = optionalMoney(s.printedTotal) != null ? optionalMoney(s.printedTotal) : optionalMoney(s.receiptTotal);
      if (printed != null) {
        if (optionalMoney(s.receiptTotal) == null) s.receiptTotal = printed;
        if (optionalMoney(s.printedTotal) == null) s.printedTotal = printed;
        var itemSum = 0;
        for (var ii = 0; ii < (s.items || []).length; ii++) itemSum += Number(s.items[ii].price) || 0;
        if (printed > itemSum + (Number(s.tax) || 0) + 0.04) {
          s.gratuityOnReceipt = true;
          if (!s.receiptGrat) s.receiptGrat = money(printed - itemSum - (Number(s.tax) || 0));
        }
      }
      s.appVersion = APP_VERSION;
    }
    if (parseInt(s.appVersion, 10) < APP_VERSION || s.appVersion == null) s.appVersion = APP_VERSION;
    return s;
  }

  /* Expand item assignees: group ids become their members (unique).
     Empty groups are returned as their own buckets so the money isn't lost. */
  function expandAssignees(assignedTo, people, groups) {
    var peopleSet = {};
    var i, id, g, k, mid;
    for (i = 0; i < (people || []).length; i++) peopleSet[String(people[i].id)] = true;
    var personIds = [];
    var personSeen = {};
    var emptyGroups = [];
    var emptySeen = {};
    var unknown = [];
    var ids = assignedTo || [];
    for (i = 0; i < ids.length; i++) {
      id = ids[i];
      g = findById(groups, id);
      if (g) {
        var valid = [];
        for (k = 0; k < (g.memberIds || []).length; k++) {
          mid = g.memberIds[k];
          if (peopleSet[String(mid)]) valid.push(mid);
        }
        if (!valid.length) {
          if (!emptySeen[g.id]) {
            emptySeen[g.id] = true;
            emptyGroups.push({ id: g.id, name: g.name });
          }
        } else {
          for (k = 0; k < valid.length; k++) {
            if (!personSeen[valid[k]]) {
              personSeen[valid[k]] = true;
              personIds.push(valid[k]);
            }
          }
        }
      } else if (peopleSet[String(id)]) {
        if (!personSeen[String(id)]) {
          personSeen[String(id)] = true;
          personIds.push(id);
        }
      } else {
        unknown.push(id);
      }
    }
    return { personIds: personIds, emptyGroups: emptyGroups, unknown: unknown };
  }

  function computeSplit(state) {
    var items = state.items || [];
    var people = state.people || [];
    var taxAmt = money(Number(state.tax) || 0);
    var subtotal = 0;
    var i, j, item, share, r;

    for (i = 0; i < items.length; i++) subtotal += Number(items[i].price) || 0;
    subtotal = money(subtotal);

    function optionalMoney(v) {
      if (v == null || v === "") return null;
      var n = Number(v);
      if (!isFinite(n)) return null;
      return money(n);
    }

    var receiptTotal = optionalMoney(state.receiptTotal);
    var printedTotal = optionalMoney(state.printedTotal);
    var printedSub = optionalMoney(state.receiptSubtotal);
    var tip;
    var grand;
    // Tax and tip stay separate. A set receipt total is the grand.
    // Never add an extra 20% on top of a printed total.
    if (state.gratuityOnReceipt) {
      tip = money(Number(state.receiptGrat) || 0);
    } else if (state.tipAmount != null && state.tipAmount !== "" && state.customTipAmount) {
      tip = money(Number(state.tipAmount) || 0);
    } else if (receiptTotal != null) {
      var base = printedSub != null ? printedSub : subtotal;
      tip = money(receiptTotal - base - taxAmt);
    } else {
      tip = money(subtotal * (Number(state.tipPercent) || 0) / 100);
    }
    if (receiptTotal != null) {
      grand = receiptTotal;
    } else {
      grand = money(subtotal + taxAmt + tip);
    }

    var results = people.map(function (p) {
      return { id: p.id, name: p.name, itemTotal: 0, lines: [] };
    });
    var byId = {};
    for (i = 0; i < results.length; i++) byId[results[i].id] = results[i];

    var groups = state.groups || [];
    var emptyBoxes = {};
    var unassignedItems = 0;
    var unassignedLines = [];

    for (i = 0; i < items.length; i++) {
      item = items[i];
      var exp = expandAssignees(item.assignedTo || [], people, groups);
      var price = Number(item.price) || 0;
      var targetCount = exp.personIds.length + exp.emptyGroups.length;
      if (!targetCount) {
        unassignedItems += price;
        unassignedLines.push({ name: item.name, price: price });
        continue;
      }
      share = price / targetCount;
      var splitFlag = targetCount > 1;
      for (j = 0; j < exp.personIds.length; j++) {
        r = byId[exp.personIds[j]];
        if (r) {
          r.itemTotal += share;
          r.lines.push({
            name: item.name,
            share: share,
            split: splitFlag,
            among: targetCount
          });
        } else {
          unassignedItems += share;
        }
      }
      for (j = 0; j < exp.emptyGroups.length; j++) {
        var eg = exp.emptyGroups[j];
        if (!emptyBoxes[eg.id]) emptyBoxes[eg.id] = { id: eg.id, name: eg.name, itemTotal: 0, lines: [] };
        emptyBoxes[eg.id].itemTotal += share;
        emptyBoxes[eg.id].lines.push({
          name: item.name,
          share: share,
          split: splitFlag,
          among: targetCount
        });
      }
    }
    unassignedItems = money(unassignedItems);

    function prorate(amount, base) {
      if (subtotal <= 0) return 0;
      return (base / subtotal) * amount;
    }

    var buckets = results.map(function (p) {
      var taxExact = prorate(taxAmt, p.itemTotal);
      var tipExact = prorate(tip, p.itemTotal);
      return {
        id: p.id,
        name: p.name,
        lines: p.lines,
        itemTotal: p.itemTotal,
        taxExact: taxExact,
        tipExact: tipExact,
        totalExact: p.itemTotal + taxExact + tipExact
      };
    });

    var unTax = prorate(taxAmt, unassignedItems);
    var unTip = prorate(tip, unassignedItems);
    var unExact = unassignedItems + unTax + unTip;

    var emptyBucketList = [];
    Object.keys(emptyBoxes).forEach(function (gid) {
      var box = emptyBoxes[gid];
      var taxExact = prorate(taxAmt, box.itemTotal);
      var tipExact = prorate(tip, box.itemTotal);
      emptyBucketList.push({
        id: box.id,
        name: box.name,
        lines: box.lines,
        itemTotal: box.itemTotal,
        taxExact: taxExact,
        tipExact: tipExact,
        totalExact: box.itemTotal + taxExact + tipExact
      });
    });

    var entries = buckets.map(function (b) {
      return { key: "p:" + b.id, exact: b.totalExact };
    });
    for (i = 0; i < emptyBucketList.length; i++) {
      entries.push({ key: "g:" + emptyBucketList[i].id, exact: emptyBucketList[i].totalExact });
    }
    entries.push({ key: "unassigned", exact: unExact });

    var grandCents = toCents(grand);
    var totalCentsMap = largestRemainder(entries, grandCents);

    var peopleOut = buckets.map(function (b) {
      var totalCents = totalCentsMap["p:" + b.id] || 0;
      var itemCents = toCents(b.itemTotal);
      var taxCents = toCents(b.taxExact);
      var tipCents = toCents(b.tipExact);
      var raw = itemCents + taxCents + tipCents;
      tipCents += totalCents - raw;
      return {
        id: b.id,
        name: b.name,
        lines: b.lines.map(function (ln) {
          return { name: ln.name, share: money(ln.share), split: ln.split, among: ln.among };
        }),
        itemTotal: fromCents(itemCents),
        taxShare: fromCents(taxCents),
        tipShare: fromCents(tipCents),
        total: fromCents(totalCents)
      };
    });

    var unTotalCents = totalCentsMap.unassigned || 0;
    var unItemCents = toCents(unassignedItems);
    var unTaxCents = toCents(unTax);
    var unTipCents = toCents(unTip);
    unTipCents += unTotalCents - (unItemCents + unTaxCents + unTipCents);

    var emptyOut = {};
    for (i = 0; i < emptyBucketList.length; i++) {
      var eb = emptyBucketList[i];
      var eTotalCents = totalCentsMap["g:" + eb.id] || 0;
      var eItemCents = toCents(eb.itemTotal);
      var eTaxCents = toCents(eb.taxExact);
      var eTipCents = toCents(eb.tipExact);
      eTipCents += eTotalCents - (eItemCents + eTaxCents + eTipCents);
      emptyOut[eb.id] = {
        id: eb.id,
        name: eb.name,
        lines: eb.lines.map(function (ln) {
          return { name: ln.name, share: money(ln.share), split: ln.split, among: ln.among };
        }),
        itemTotal: fromCents(eItemCents),
        taxShare: fromCents(eTaxCents),
        tipShare: fromCents(eTipCents),
        total: fromCents(eTotalCents)
      };
    }

    var peopleById = {};
    for (i = 0; i < peopleOut.length; i++) peopleById[String(peopleOut[i].id)] = peopleOut[i];
    var inGroup = {};
    var groupRows = [];
    for (i = 0; i < groups.length; i++) {
      var g = groups[i];
      var members = [];
      for (j = 0; j < (g.memberIds || []).length; j++) {
        var mem = peopleById[String(g.memberIds[j])];
        if (mem) {
          members.push(mem);
          inGroup[String(mem.id)] = true;
        }
      }
      var gItem = 0, gTax = 0, gTip = 0, gTotal = 0, gLines = [];
      if (members.length) {
        for (j = 0; j < members.length; j++) {
          gItem += members[j].itemTotal;
          gTax += members[j].taxShare;
          gTip += members[j].tipShare;
          gTotal += members[j].total;
          for (var li = 0; li < members[j].lines.length; li++) gLines.push(members[j].lines[li]);
        }
      } else if (emptyOut[g.id]) {
        gItem = emptyOut[g.id].itemTotal;
        gTax = emptyOut[g.id].taxShare;
        gTip = emptyOut[g.id].tipShare;
        gTotal = emptyOut[g.id].total;
        gLines = emptyOut[g.id].lines.slice();
      }
      groupRows.push({
        id: g.id,
        name: g.name,
        count: members.length,
        memberIds: (g.memberIds || []).slice(),
        members: members,
        lines: gLines,
        itemTotal: money(gItem),
        taxShare: money(gTax),
        tipShare: money(gTip),
        total: money(gTotal)
      });
    }
    var solos = peopleOut.filter(function (p) { return !inGroup[String(p.id)]; });

    return {
      subtotal: subtotal,
      tax: taxAmt,
      tip: tip,
      grand: grand,
      receiptTotal: receiptTotal,
      printedTotal: printedTotal,
      totalMismatch: printedTotal != null && Math.abs(grand - printedTotal) > 0.009,
      people: peopleOut,
      groups: groupRows,
      solos: solos,
      unassigned: {
        items: fromCents(unItemCents),
        taxShare: fromCents(unTaxCents),
        tipShare: fromCents(unTipCents),
        total: fromCents(unTotalCents),
        lines: unassignedLines
      }
    };
  }

  function formatMoney(n) {
    var v = money(n);
    var sign = v < 0 ? "-" : "";
    return sign + "$" + Math.abs(v).toFixed(2);
  }

  function buildShareText(split, opts) {
    opts = opts || {};
    var lines = [];
    lines.push("Check split");
    lines.push("────────────");
    var view = opts.view || "person";
    var useGroups = view === "group" && split.groups && split.groups.length;
    if (useGroups) {
      var groupedIds = {};
      for (var gi = 0; gi < split.groups.length; gi++) {
        var gr = split.groups[gi];
        var mids = gr.memberIds || [];
        for (var mj = 0; mj < mids.length; mj++) groupedIds[String(mids[mj])] = true;
        var mems = gr.members || [];
        for (mj = 0; mj < mems.length; mj++) groupedIds[String(mems[mj].id)] = true;
        if (gr.itemTotal === 0 && gr.total === 0) continue;
        var glabel = gr.count ? gr.name + " (" + gr.count + ")" : gr.name;
        lines.push(glabel + ": " + formatMoney(gr.total));
      }
      var solos = split.solos || [];
      for (var si = 0; si < solos.length; si++) {
        var sp = solos[si];
        if (groupedIds[String(sp.id)]) continue;
        if (sp.itemTotal === 0 && sp.total === 0) continue;
        lines.push(sp.name + ": " + formatMoney(sp.total));
      }
    } else {
      for (var i = 0; i < (split.people || []).length; i++) {
        var p = split.people[i];
        if (p.itemTotal === 0 && p.total === 0) continue;
        lines.push(p.name + ": " + formatMoney(p.total));
      }
    }
    if (split.unassigned.total > 0) {
      lines.push("Unassigned: " + formatMoney(split.unassigned.total));
    }
    lines.push("────────────");
    lines.push("Subtotal: " + formatMoney(split.subtotal));
    lines.push("Tax: " + formatMoney(split.tax));
    var tipLabel = opts.gratuityOnReceipt ? "Tip (on receipt)" : "Tip" + (opts.tipPercent != null ? " (" + opts.tipPercent + "%)" : "");
    lines.push(tipLabel + ": " + formatMoney(split.tip));
    lines.push("Grand: " + formatMoney(split.grand));
    if (opts.venmo) {
      lines.push("");
      lines.push("Venmo: " + opts.venmo);
    }
    return lines.join("\n");
  }

  function mergeLines(lines) {
    var map = {};
    var order = [];
    for (var i = 0; i < (lines || []).length; i++) {
      var ln = lines[i];
      var key = String(ln.name || "") + "\0" + String(ln.among || 1) + "\0" + (ln.split ? "1" : "0");
      if (!map[key]) {
        map[key] = { name: ln.name, share: 0, split: !!ln.split, among: ln.among || 1 };
        order.push(key);
      }
      map[key].share += Number(ln.share) || 0;
    }
    return order.map(function (k) {
      var row = map[k];
      row.share = money(row.share);
      return row;
    });
  }

  function buildSmsText(entity, opts) {
    opts = opts || {};
    var lines = [];
    var title = entity && entity.name ? String(entity.name) : "";
    if (entity && entity.count) title += " (" + entity.count + ")";
    lines.push(title);
    if (entity && entity.members && entity.members.length) {
      lines.push(entity.members.map(function (m) { return m.name; }).join(", "));
    }
    lines.push("");
    var itemLines = mergeLines((entity && entity.lines) || []);
    for (var i = 0; i < itemLines.length; i++) {
      var ln = itemLines[i];
      var tag = ln.split && ln.among > 1 ? " (\u00f7" + ln.among + ")" : "";
      lines.push(ln.name + tag + "  " + formatMoney(ln.share));
    }
    if (itemLines.length) lines.push("");
    lines.push("Items: " + formatMoney(entity && entity.itemTotal));
    lines.push("Tax: " + formatMoney(entity && entity.taxShare));
    lines.push("Tip: " + formatMoney(entity && entity.tipShare));
    lines.push("Total: " + formatMoney(entity && entity.total));
    if (opts.venmoUrl) {
      lines.push("");
      lines.push("Venmo: " + opts.venmoUrl);
    } else if (opts.venmo) {
      lines.push("");
      lines.push("Venmo: @" + String(opts.venmo).replace(/^@/, ""));
    }
    return lines.join("\n");
  }

  function normalizePhone(phone) {
    var raw = String(phone || "").trim();
    if (!raw) return "";
    var hasPlus = raw.charAt(0) === "+";
    var digits = raw.replace(/\D/g, "");
    if (!digits) return "";
    if (hasPlus) return "+" + digits;
    if (digits.length === 10) return "+1" + digits;
    if (digits.length === 11 && digits.charAt(0) === "1") return "+1" + digits.slice(1);
    return "+" + digits;
  }

  function isIosUserAgent(ua) {
    var s = String(ua || (typeof navigator !== "undefined" && navigator.userAgent) || "");
    return /iPhone|iPad|iPod/i.test(s);
  }

  function smsHref(body, phone, ua) {
    var num = normalizePhone(phone);
    var enc = encodeURIComponent(body || "");
    // iOS Messages drops the number if we use ?&body= or ?body=.
    // iOS: sms:+1XXXXXXXXXX&body=    Android: sms:+1XXXXXXXXXX?body=
    if (isIosUserAgent(ua)) {
      return (num ? "sms:" + num : "sms:") + "&body=" + enc;
    }
    return (num ? "sms:" + num : "sms:") + "?body=" + enc;
  }

  function splitIntoUnits(item) {
    var qty = parseInt(item.qty, 10);
    if (!isFinite(qty) || qty < 2) {
      return [{
        name: item.name,
        price: money(item.price),
        qty: 1,
        assignedTo: (item.assignedTo || []).slice()
      }];
    }
    var totalCents = Math.round((Number(item.price) || 0) * 100);
    var base = Math.floor(totalCents / qty);
    var rem = totalCents - base * qty;
    var rawName = String(item.name || "").replace(/^\d{1,2}\s*[xX×]\s*/, "").replace(/^\d{1,2}\s+/, "").trim() || item.name;
    var units = [];
    for (var i = 0; i < qty; i++) {
      var c = base + (i >= qty - rem ? 1 : 0);
      units.push({
        name: rawName + " (" + (i + 1) + "/" + qty + ")",
        price: c / 100,
        qty: 1,
        assignedTo: []
      });
    }
    return units;
  }

  var api = {
    money: money,
    toCents: toCents,
    parseReceipt: parseReceipt,
    parseQtyName: parseQtyName,
    classifyName: classifyName,
    trailingPrice: trailingPrice,
    extractPricedLine: extractPricedLine,
    normalizeReceiptLines: normalizeReceiptLines,
    reconcileItems: reconcileItems,
    looksLikeSummary: looksLikeSummary,
    normalizePhone: normalizePhone,
    isIosUserAgent: isIosUserAgent,
    computeSplit: computeSplit,
    formatMoney: formatMoney,
    buildShareText: buildShareText,
    largestRemainder: largestRemainder,
    splitIntoUnits: splitIntoUnits,
    mergeLines: mergeLines,
    buildSmsText: buildSmsText,
    smsHref: smsHref,
    expandAssignees: expandAssignees,
    migrateState: migrateState,
    APP_VERSION: APP_VERSION,
    findById: findById
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ReceiptSplit = api;
  }
})(typeof window !== "undefined" ? window : global);
