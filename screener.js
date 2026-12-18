/* ─────────────────────────────────────────────────────────────
   🔎 탱크 스크리너 설치 탭 — 북마크용 코드 · 탬퍼몽키 스크립트
   data/screener_bm.txt : v182.17 북마크용 코드 원문 (손대지 않고 그대로 복사)
   data/screener_us.txt : v182.17 탬퍼몽키(PC 네이버 호가 브리지) 스크립트 원문
   코드는 탭을 처음 열었을 때만 받아 옵니다 (토론방·동별 활발도 첫 로딩에 영향 없음).
   ───────────────────────────────────────────────────────────── */
window.SCR = (function () {
  "use strict";

  var VER = "182.17";
  var SRC = {
    bm: {
      url: "data/screener_bm.txt?v=" + VER,
      box: "scrBmBox", ta: "scrBm", msg: "scrBmMsg", btn: "scrCopyBm", tog: "scrToggleBm", state: "scrBmState",
      openLabel: "코드 펼쳐 보기", closeLabel: "코드 접기",
      copied: "복사됨! 이제 ②를 진행하세요.",
      manual: "자동 복사가 안 되면 아래 상자를 길게 눌러 전체 선택 후 복사하세요."
    },
    us: {
      url: "data/screener_us.txt?v=" + VER,
      box: "scrUsBox", ta: "scrUs", msg: "scrUsMsg", btn: "scrCopyUs", tog: "scrToggleUs", state: "scrUsState",
      openLabel: "스크립트 펼쳐 보기", closeLabel: "스크립트 접기",
      copied: "복사됨! Tampermonkey 새 스크립트에 붙여넣으세요.",
      manual: "자동 복사가 안 되면 상자 안을 전체 선택 후 복사하세요."
    }
  };

  var data = { bm: null, us: null };
  var wait = { bm: null, us: null };

  function $(id) { return document.getElementById(id); }
  function chars(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  function msg(key, text, kind) {
    var el = $(SRC[key].msg);
    if (!el) return;
    el.textContent = text || "";
    el.className = "scr-msg" + (kind ? " " + kind : "");
  }
  function setState(key, text) {
    var el = $(SRC[key].state);
    if (el) el.textContent = text || "";
  }

  function load(key) {
    if (data[key] != null) return Promise.resolve(data[key]);
    if (wait[key]) return wait[key];
    var cfg = SRC[key];
    setState(key, "코드를 불러오는 중…");
    msg(key, "코드를 불러오는 중…", "info");
    wait[key] = fetch(cfg.url, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (t) {
      data[key] = t;
      var ta = $(cfg.ta);
      if (ta) ta.value = t;
      setState(key, "준비 완료 · 원문 그대로 " + chars(t.length) + "자");
      msg(key, "", "info");
      return t;
    }).catch(function (e) {
      wait[key] = null;
      var why = (e && e.message) ? e.message : "네트워크 오류";
      setState(key, "불러오지 못했습니다");
      msg(key, "코드를 불러오지 못했습니다 (" + why + ") — 잠시 후 다시 눌러 주세요.", "err");
      throw e;
    });
    return wait[key];
  }

  function setBox(key, open) {
    var cfg = SRC[key];
    var box = $(cfg.box), tog = $(cfg.tog);
    if (!box) return;
    box.hidden = !open;
    if (tog) {
      tog.setAttribute("aria-expanded", open ? "true" : "false");
      if (!tog.dataset.label) tog.dataset.label = tog.textContent;
      tog.textContent = open ? cfg.closeLabel : cfg.openLabel;
    }
  }

  function selectTa(key) {
    var cfg = SRC[key];
    var ta = $(cfg.ta);
    if (!ta) return null;
    if ($(cfg.box) && $(cfg.box).hidden) setBox(key, true);
    try { ta.focus(); } catch (e) {}
    try { ta.select(); ta.setSelectionRange(0, ta.value.length); } catch (e2) {}
    return ta;
  }

  function fallbackCopy(key) {
    var ta = selectTa(key);
    if (!ta) return false;
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    return ok;
  }

  function flash(btn, label) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = label;
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.textContent = btn.dataset.label; }, 2200);
  }

  function doCopy(key, t) {
    var cfg = SRC[key];
    var btn = $(cfg.btn);
    function done(ok) {
      if (ok) {
        msg(key, cfg.copied, "ok");
        flash(btn, "복사됨 ✓");
      } else {
        msg(key, cfg.manual, "err");
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { done(true); },
        function () { done(fallbackCopy(key)); });
    } else {
      done(fallbackCopy(key));
    }
  }

  function copyKey(key) {
    var cfg = SRC[key];
    var btn = $(cfg.btn);
    if (data[key] != null) { doCopy(key, data[key]); return; }
    if (btn) btn.disabled = true;
    load(key).then(function (t) {
      if (btn) btn.disabled = false;
      doCopy(key, t);
    }).catch(function () {
      if (btn) btn.disabled = false;
    });
  }

  function bind() {
    Object.keys(SRC).forEach(function (key) {
      var cfg = SRC[key];
      var btn = $(cfg.btn), tog = $(cfg.tog);
      if (btn) btn.addEventListener("click", function () { copyKey(key); });
      if (tog) tog.addEventListener("click", function () {
        var box = $(cfg.box);
        var open = box ? box.hidden : false;
        setBox(key, open);
        if (open && data[key] == null) load(key).catch(function () {});
      });
    });
  }

  function setActive(on) {
    var sec = $("screener");
    if (!sec) return;
    sec.classList.toggle("on", !!on);
    if (!on) return;
    load("us").catch(function () {});
    load("bm").catch(function () {});
  }

  bind();

  return {
    setActive: setActive,
    _get: function (key) { return data[key]; },
    _t: { SRC: SRC, load: load }
  };
})();
