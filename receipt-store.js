/* IndexedDB receipt photos + past checks. Browser only. */
(function (root) {
  "use strict";

  var DB_NAME = "split-the-check";
  var DB_VER = 1;
  var IMAGE_STORE = "images";
  var META_STORE = "meta";
  var MAX_CHECKS = 20;

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!root.indexedDB) {
        reject(new Error("IndexedDB not available"));
        return;
      }
      var req = root.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IMAGE_STORE)) db.createObjectStore(IMAGE_STORE);
        if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error); };
    });
  }

  function compressImage(source, maxEdge, quality) {
    maxEdge = maxEdge || 1600;
    quality = quality == null ? 0.84 : quality;
    return new Promise(function (resolve, reject) {
      var url = null;
      var img = new Image();
      img.onload = function () {
        try {
          if (url) URL.revokeObjectURL(url);
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, maxEdge / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          var ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, cw, ch);
          if (c.toBlob) {
            c.toBlob(function (blob) {
              if (!blob) reject(new Error("Could not compress image"));
              else resolve(blob);
            }, "image/jpeg", quality);
          } else {
            var data = c.toDataURL("image/jpeg", quality);
            var bin = atob(data.split(",")[1] || "");
            var arr = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            resolve(new Blob([arr], { type: "image/jpeg" }));
          }
        } catch (e) { reject(e); }
      };
      img.onerror = function () {
        if (url) URL.revokeObjectURL(url);
        reject(new Error("Could not open image"));
      };
      if (typeof source === "string") {
        img.src = source;
      } else {
        url = URL.createObjectURL(source);
        img.src = url;
      }
    });
  }

  function saveReceipt(checkId, blob, meta) {
    return openDb().then(function (db) {
      var tx = db.transaction([IMAGE_STORE, META_STORE], "readwrite");
      if (blob) tx.objectStore(IMAGE_STORE).put(blob, checkId);
      var record = Object.assign({ id: checkId, savedAt: Date.now() }, meta || {});
      tx.objectStore(META_STORE).put(record);
      return txDone(tx).then(function () {
        return trimOld(db);
      }).then(function () { return record; });
    });
  }

  function trimOld(db) {
    return new Promise(function (resolve) {
      var tx = db.transaction([IMAGE_STORE, META_STORE], "readwrite");
      var req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = function () {
        var all = (req.result || []).slice().sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
        all.slice(MAX_CHECKS).forEach(function (row) {
          tx.objectStore(META_STORE).delete(row.id);
          tx.objectStore(IMAGE_STORE).delete(row.id);
        });
      };
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { resolve(); };
    });
  }

  function getReceiptBlob(checkId) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(IMAGE_STORE, "readonly").objectStore(IMAGE_STORE).get(checkId);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function getMeta(checkId) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(META_STORE, "readonly").objectStore(META_STORE).get(checkId);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function listReceipts() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(META_STORE, "readonly").objectStore(META_STORE).getAll();
        req.onsuccess = function () {
          var all = (req.result || []).slice().sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
          resolve(all);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return []; });
  }

  function deleteReceipt(checkId) {
    return openDb().then(function (db) {
      var tx = db.transaction([IMAGE_STORE, META_STORE], "readwrite");
      tx.objectStore(IMAGE_STORE).delete(checkId);
      tx.objectStore(META_STORE).delete(checkId);
      return txDone(tx);
    });
  }

  function shareOrDownload(blob, filename) {
    filename = filename || "receipt.jpg";
    var file;
    try {
      file = new File([blob], filename, { type: blob.type || "image/jpeg" });
    } catch (e) {
      file = blob;
    }
    if (navigator.share && navigator.canShare) {
      try {
        if (file instanceof File && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: "Receipt" });
        }
      } catch (e) {}
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
    return Promise.resolve();
  }

  root.ReceiptStore = {
    compressImage: compressImage,
    saveReceipt: saveReceipt,
    getReceiptBlob: getReceiptBlob,
    getMeta: getMeta,
    listReceipts: listReceipts,
    deleteReceipt: deleteReceipt,
    shareOrDownload: shareOrDownload
  };
})(typeof window !== "undefined" ? window : global);
