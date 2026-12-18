/* ─────────────────────────────────────────────────────────────
   📊 전국 빌라·오피스텔 동별 활발도 — 정적 JSON 판 (서버 없음)
   data/dong_stats.json  : 252개 시군구 · 3,541개 동 (all/villa/offi) + 월별 12개월
   data/sgg/{코드}.json  : 시군구별 단지·개별 거래 (내 물건 판정용, 필요할 때만 받음)
   ───────────────────────────────────────────────────────────── */
window.TV = (function () {
  "use strict";

  var BUILD = "20261218b";
  var KIND_KO = { all: "전체", villa: "빌라", offi: "오피스텔" };
  var KIND_IDX = { all: 0, villa: 1, offi: 2 };
  var KIND_OF = ["all", "villa", "offi"];
  var SORT_KO = { trades: "거래량순", up: "증가순", down: "감소순", q1_low: "급매선 낮은순" };
  var LS_LIST = "tv_listings_v1";
  var SS_STATE = "tv_state_v1";

  /* dong_stats.json rows 열 위치 */
  var I = { sgg: 0, bjd: 1, dong: 2, kind: 3, t12: 4, tp: 5, chg: 6, q1: 7, q2: 8, q3: 9,
            med: 10, p25: 11, p75: 12, t6: 13, p6: 14, chg6: 15, l3: 16, p3: 17, mom: 18,
            area: 19, bld: 20, b3: 21, bulk: 22, bulkp: 23, grade: 24, m: 25 };

  var D = null, REG = [], ROWS = [], BYDONG = {}, MONTHS = [];
  var st = { kind: "all", sido: "all", sgg: "all", sort: "trades", q: "", limit: 40 };
  var selected = null;
  var LISTINGS = {};
  var sggCache = {};
  var loading = false, loaded = false, failed = null;
  var listEl = null, countEl = null, titleEl = null, moreEl = null;
  var STORE = { list: [] };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function comma(n) { return String(Math.round(n == null ? 0 : n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function isNum(v) { return v != null && v !== "" && !isNaN(v); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function fmtPpp(v) { return isNum(v) ? Number(v).toFixed(1) : "—"; }
  function fmtManwon(v) {
    if (!isNum(v)) return "—";
    v = Math.round(Number(v));
    if (v >= 10000) {
      var eok = Math.floor(v / 10000), man = v % 10000;
      return comma(eok) + "억" + (man ? " " + comma(man) + "만원" : "원");
    }
    return comma(v) + "만원";
  }
  function fmtPriceShort(v) {
    if (!isNum(v)) return "—";
    v = Number(v);
    if (v >= 10000) { var s = (v / 10000).toFixed(1); if (s.slice(-2) === ".0") s = s.slice(0, -2); return s + "억"; }
    return comma(v) + "만";
  }
  function chgText(v, prevZero) {
    if (prevZero) return "신규";
    if (!isNum(v)) return "—";
    var n = Number(v);
    return (n > 0 ? "▲" : n < 0 ? "▼" : "") + Math.abs(n).toFixed(1) + "%";
  }
  function chgHtml(v, prevZero) {
    if (prevZero) return '<b class="none">신규</b>';
    if (!isNum(v)) return '<b class="none">—</b>';
    var n = Number(v);
    return '<b class="' + (n > 0 ? "up" : n < 0 ? "down" : "") + '">' +
      (n > 0 ? "▲" : n < 0 ? "▼" : "") + Math.abs(n).toFixed(1) + "%</b>";
  }
  function gradeCls(g) { return g === "활발" ? "high" : g === "보통" ? "mid" : "low"; }
  function pctile(vals, p) {
    var v = vals.slice().sort(function (a, b) { return a - b; });
    var n = v.length;
    if (!n) return null;
    var idx = (n - 1) * p, lo = Math.floor(idx), hi = Math.min(lo + 1, n - 1), f = idx - lo;
    return v[lo] * (1 - f) + v[hi] * f;
  }
  function median(vals) { return pctile(vals, 0.5); }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      clearTimeout(t);
      var a = arguments, c = this;
      t = setTimeout(function () { fn.apply(c, a); }, ms);
    };
  }
  function normJibun(s) {
    s = String(s == null ? "" : s).trim();
    if (!s) return "";
    if (s.indexOf("-") >= 0) {
      var p = s.split("-");
      var a = parseInt(p[0], 10), b = parseInt(p[1], 10);
      return (isNaN(a) || isNaN(b)) ? s : a + "-" + b;
    }
    var n = parseInt(s, 10);
    return isNaN(n) ? s : String(n);
  }
  function cssEsc(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/["\\]/g, "\\$&");
  }

  /* ── 저장소 ── */
  function loadListings() {
    LISTINGS = {};
    try {
      var raw = localStorage.getItem(LS_LIST);
      if (raw) { var o = JSON.parse(raw); if (o && typeof o === "object") LISTINGS = o; }
    } catch (e) {}
  }
  function saveListings() {
    try { localStorage.setItem(LS_LIST, JSON.stringify(LISTINGS)); } catch (e) {}
  }
  function saveState() {
    try {
      sessionStorage.setItem(SS_STATE, JSON.stringify({ kind: st.kind, sido: st.sido, sgg: st.sgg, sort: st.sort }));
    } catch (e) {}
  }
  function restoreState() {
    try {
      var raw = sessionStorage.getItem(SS_STATE);
      if (!raw) return;
      var o = JSON.parse(raw) || {};
      if (KIND_IDX[o.kind] != null) st.kind = o.kind;
      if (o.sort && SORT_KO[o.sort]) st.sort = o.sort;
      if (o.sido) st.sido = o.sido;
      if (o.sgg) st.sgg = o.sgg;
    } catch (e) {}
  }

  /* ── 활발도(‰) ── */
  function activeInfo(trades12, listings) {
    if (!listings || listings <= 0 || !isNum(trades12)) return null;
    var per = trades12 / listings * 1000;
    var grade = per >= 1000 ? "high" : per >= 500 ? "mid" : "low";
    return { per: per, grade: grade, label: grade === "high" ? "활발" : grade === "mid" ? "보통" : "한산" };
  }
  function fmtPer(per) { return per >= 10000 ? comma(per) + "‰" : per.toFixed(1) + "‰"; }
  function actBadge(row, n) {
    var a = activeInfo(row[I.t12], n);
    if (!a) return "";
    return '<span class="tv-actb ' + a.grade + '" title="활발도(‰) = 최근 1년 거래 ÷ 매물 ' + comma(n) +
      ' × 1,000">' + fmtPer(a.per) + "</span>";
  }
  function actHtml(row, n) {
    var a = activeInfo(row[I.t12], n);
    if (!a) {
      return '<div class="tv-act-out"><span class="big" style="font-size:13.5px;font-weight:700;color:var(--muted)">매물 입력 시 활발도 계산</span>' +
        '<span class="sub">활발도(‰) = 최근 1년 거래 ' + comma(row[I.t12]) + "건 ÷ 매물 수 × 1,000</span></div>";
    }
    return '<div class="tv-act-out"><span class="big ' + a.grade + '">' + comma(a.per) + "<small>‰</small></span>" +
      '<span class="sub"><span class="tv-badge ' + a.grade + '" style="min-height:19px;padding:0 7px">' + a.label + "</span> " +
      comma(row[I.t12]) + "건 ÷ 매물 " + comma(n) + "채</span></div>";
  }

  /* ── 데이터 로드 ── */
  function loadData() {
    if (loading || loaded) return Promise.resolve();
    loading = true;
    paintBody();
    return fetch("data/dong_stats.json?v=" + BUILD).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      D = j;
      REG = j.regions || [];
      ROWS = j.rows || [];
      MONTHS = (j.meta && j.meta.months) || [];
      BYDONG = {};
      for (var i = 0; i < ROWS.length; i++) {
        var r = ROWS[i], k = r[I.sgg] + "|" + r[I.bjd];
        var slot = BYDONG[k] || (BYDONG[k] = { all: null, villa: null, offi: null });
        slot[KIND_OF[r[I.kind]]] = r;
      }
      loaded = true;
      loading = false;
      restoreState();
      paintBody();
    }).catch(function (e) {
      loading = false;
      failed = (e && e.message) || "데이터를 불러오지 못했습니다";
      paintBody();
    });
  }

  /* ── 골격 ── */
  function buildShell() {
    var tv = $("tv");
    if (!tv || tv.dataset.built === "1") return;
    tv.dataset.built = "1";
    tv.innerHTML =
      '<div class="tv-wrap">' +
        '<div class="tv-head">' +
          "<div>" +
            "<h2>📊 전국 빌라·오피스텔 동별 활발도</h2>" +
            '<p class="tv-meta" id="tvMetaLine">전국 시군구·동별 거래 활발도 · 국토부 실거래 · 통매매·공공기관 매입 제외</p>' +
          "</div>" +
          '<div class="tv-stamp" id="tvStamp"></div>' +
        "</div>" +
        '<div id="tvBody"><div class="tv-loading">전국 데이터를 불러오는 중…</div></div>' +
      "</div>";
  }

  function paintBody() {
    buildShell();
    var body = $("tvBody");
    if (!body) return;
    if (failed) {
      body.innerHTML = '<div class="tv-err"><b>데이터를 불러오지 못했습니다.</b><br>' + esc(failed) +
        "<br>잠시 뒤 탭을 다시 열어 주세요.</div>";
      return;
    }
    if (!loaded) {
      body.innerHTML = '<div class="tv-loading">전국 데이터를 불러오는 중… (약 1MB, 처음 한 번만)</div>';
      return;
    }
    if (listEl) return;
    if (!mountBody()) return;
    fillHead();
    apply();
  }

  function fillHead() {
    var c = (D.meta && D.meta.counts) || {};
    var meta = (D.meta && D.meta.window && D.meta.window.label) || "최근 1년";
    var prev = (D.meta && D.meta.prev_window && D.meta.prev_window.label) || "전년";
    var ml = $("tvMetaLine");
    if (ml) {
      ml.textContent = "전국 " + REG.length + "개 시군구 · " + comma(c.dongs || 0) + "개 동 · " + meta +
        " vs " + prev + " · 국토부 실거래 · 통매매·공공기관 매입 제외";
    }
    var sp = $("tvStamp");
    if (sp) {
      sp.innerHTML = "수집 " + String(D.generated || "").slice(0, 16).replace("T", " ") +
        "<br>정상거래 " + comma(c.trades12 || 0) + "건 · 통매매 " + comma(c.bulk12 || 0) + "건 제외";
    }
  }

  var BODY_HTML = '' +
    '<div class="tv-stats">' +
      '<div class="tv-stats-grid">' +
        '<div class="tv-stat"><span class="tv-stat-label">최근 1년 거래</span>' +
          '<div class="tv-stat-num" id="tvStTrades">—</div><div class="tv-stat-sub" id="tvStTradesSub"></div></div>' +
        '<div class="tv-stat"><span class="tv-stat-label">전년 대비 증가한 동</span>' +
          '<div class="tv-stat-num" id="tvStUp">—</div><div class="tv-stat-sub" id="tvStUpSub"></div></div>' +
        '<div class="tv-stat"><span class="tv-stat-label">급매선 · 중위가 (동 중위값)</span>' +
          '<div class="tv-stat-num" id="tvStQ1">—</div><div class="tv-stat-sub" id="tvStQ1Sub"></div></div>' +
      "</div>" +
    "</div>" +
    '<div class="tv-filters">' +
      '<div class="tv-frow">' +
        '<div class="tv-seg" id="tvKindSeg">' +
          '<button type="button" data-kind="all" class="on">전체</button>' +
          '<button type="button" data-kind="villa">빌라</button>' +
          '<button type="button" data-kind="offi">오피스텔</button>' +
        "</div>" +
        '<select class="tv-sel" id="tvSido" aria-label="시도"></select>' +
        '<select class="tv-sel" id="tvSgg" aria-label="시군구"></select>' +
        '<input class="tv-q" id="tvQ" type="search" placeholder="동·시군구 이름 검색 (예: 두호동, 만안구)" aria-label="동 이름 검색">' +
      "</div>" +
      '<div class="tv-chips" id="tvChips">' +
        '<button class="tv-chip on" type="button" data-sort="trades">거래량순</button>' +
        '<button class="tv-chip" type="button" data-sort="up">증가순</button>' +
        '<button class="tv-chip" type="button" data-sort="down">감소순</button>' +
        '<button class="tv-chip" type="button" data-sort="q1_low">급매선 낮은순</button>' +
      "</div>" +
    "</div>" +
    '<div class="tv-card">' +
      '<div class="tv-card-head">' +
        '<h3 id="tvListTitle">전국 TOP 동</h3>' +
        '<span class="tv-count" id="tvListCount"></span>' +
      "</div>" +
      '<div class="tv-thead"><span>동</span><span>최근 1년</span><span>전년</span><span>증감</span>' +
        "<span>급매선 (만/㎡)</span><span>중위가</span><span>판정</span></div>" +
      '<div class="tv-list" id="tvList"></div>' +
      '<button class="tv-more" type="button" id="tvMore" hidden>더 보기</button>' +
    "</div>" +
    '<details class="tv-cohort" id="tvCohortCard">' +
      '<summary>🏠 내 물건 판정 <span style="font-weight:600;color:var(--muted);font-size:12px">급매선 대비 매도 시점</span>' +
        '<span class="tv-arrow" aria-hidden="true"></span></summary>' +
      '<div class="tv-cohort-body">' +
        '<p class="tv-note" style="margin:0">표에서 동을 하나 누르면 그 동 기준으로 판정합니다. 같은 유형 · 전용면적 ±20% · ' +
          "준공연도 ±7년 (기준가 입력 시 매매 중위가 ±30%) 단지를 비교군으로 잡고, 최근 6개월(10건 미만이면 12개월) " +
          "정상거래의 하위 25%를 급매선으로 봅니다.</p>" +
        '<div class="tv-cgrid">' +
          '<div class="tv-cfield"><span>선택한 동</span><div class="tv-dongname" id="tvCDong">—</div></div>' +
          '<label class="tv-cfield"><span>유형</span>' +
            '<select class="tv-sel" id="tvCKind" style="width:100%"><option value="villa">빌라(연립·다세대)</option>' +
            '<option value="offi">오피스텔</option></select></label>' +
          '<label class="tv-cfield"><span>전용면적 (㎡)</span>' +
            '<input class="tv-num" id="tvCArea" type="number" inputmode="decimal" min="1" step="0.1" placeholder="예: 59.8"></label>' +
          '<label class="tv-cfield"><span>준공연도 (선택)</span>' +
            '<input class="tv-num" id="tvCYear" type="number" inputmode="numeric" min="1960" max="2030" placeholder="예: 2015"></label>' +
          '<label class="tv-cfield"><span>매매 기준가 만원 (선택)</span>' +
            '<input class="tv-num" id="tvCPrice" type="number" inputmode="numeric" min="0" step="100" placeholder="예: 18000"></label>' +
          '<label class="tv-cfield"><span>낙찰가·내 가격 만원 (선택)</span>' +
            '<input class="tv-num" id="tvCBid" type="number" inputmode="numeric" min="0" step="100" placeholder="예: 15500"></label>' +
          '<label class="tv-cfield"><span>지번·단지명 (선택)</span>' +
            '<input class="tv-num" id="tvCJibun" type="text" placeholder="예: 1056-3 또는 두호주택"></label>' +
        "</div>" +
        '<div class="tv-sug" id="tvCMatches" hidden></div>' +
        '<div><button class="tv-go" type="button" id="tvCRun" style="margin-top:0">판정하기</button></div>' +
        '<div id="tvCResult"></div>' +
      "</div>" +
    "</details>";

  function mountBody() {
    var body = $("tvBody");
    if (!body) return false;
    body.innerHTML = BODY_HTML;
    listEl = $("tvList");
    countEl = $("tvListCount");
    titleEl = $("tvListTitle");
    moreEl = $("tvMore");
    wire();
    return true;
  }

  /* ── 이벤트 ── */
  function wire() {
    var seg = $("tvKindSeg");
    seg.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-kind]");
      if (!b) return;
      st.kind = b.dataset.kind;
      [].forEach.call(seg.children, function (x) { x.classList.toggle("on", x === b); });
      selected = null;
      st.limit = 40;
      saveState();
      apply(true);
    });

    $("tvSido").addEventListener("change", function () {
      st.sido = this.value;
      st.sgg = "all";
      st.limit = 40;
      selected = null;
      renderSggSelect();
      saveState();
      apply(true);
    });
    $("tvSgg").addEventListener("change", function () {
      st.sgg = this.value;
      st.limit = 40;
      selected = null;
      saveState();
      apply(true);
    });
    $("tvQ").addEventListener("input", debounce(function () {
      st.q = String(this.value || "").trim();
      st.limit = 40;
      apply(true);
    }, 180));
    $("tvChips").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-sort]");
      if (!b) return;
      st.sort = b.dataset.sort;
      st.limit = 40;
      [].forEach.call(this.children, function (x) { x.classList.toggle("on", x === b); });
      saveState();
      apply(true);
    });
    moreEl.addEventListener("click", function () {
      st.limit += 40;
      renderList();
    });
    listEl.addEventListener("click", function (e) {
      var go = e.target.closest(".tv-go-row");
      if (go) { openCohort(); return; }
      var btn = e.target.closest(".tv-row-btn");
      if (btn) toggleRow(btn.closest(".tv-row"));
    });
    listEl.addEventListener("input", function (e) {
      var inp = e.target.closest("input.tv-num[data-key]");
      if (!inp) return;
      var key = inp.dataset.key;
      var v = String(inp.value || "").replace(/[^0-9]/g, "");
      if (v !== inp.value && inp.value !== "") inp.value = v;
      var n = parseInt(v, 10);
      var slot = BYDONG[key];
      var row = slot ? (slot[st.kind] || slot.all) : null;
      var out = inp.closest(".tv-listing").querySelector(".tv-act-out");
      if (!n || n <= 0) {
        delete LISTINGS[key];
        saveListings();
        if (out && row) out.outerHTML = actHtml(row, null);
      } else {
        LISTINGS[key] = n;
        saveListings();
        if (out && row) out.outerHTML = actHtml(row, n);
      }
      var box = listEl.querySelector('.tv-row[data-key="' + cssEsc(key) + '"]');
      if (box && row) {
        var holder = box.querySelector(".tv-actslot");
        if (holder) holder.innerHTML = actBadge(row, LISTINGS[key]);
      }
    });

    $("tvCKind").addEventListener("change", saveCohortFields);
    ["tvCArea", "tvCYear", "tvCPrice", "tvCBid", "tvCJibun"].forEach(function (id) {
      $(id).addEventListener("change", saveCohortFields);
    });
    $("tvCJibun").addEventListener("input", debounce(doLookup, 250));
    $("tvCMatches").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-i]");
      if (b) applyLookup(parseInt(b.dataset.i, 10));
    });
    $("tvCRun").addEventListener("click", runCohort);

    fillCohortFields();
    renderSidoSelect();
    renderSortChips();
    renderKindSeg();
    syncCohortDong();
  }

  function renderKindSeg() {
    var seg = $("tvKindSeg");
    if (!seg) return;
    [].forEach.call(seg.children, function (x) { x.classList.toggle("on", x.dataset.kind === st.kind); });
  }
  function renderSortChips() {
    var box = $("tvChips");
    if (!box) return;
    [].forEach.call(box.children, function (x) { x.classList.toggle("on", x.dataset.sort === st.sort); });
  }
  function shortSido(s) {
    return String(s).replace(/특별자치도$|특별자치시$|특별시$|광역시$|도$/, "") || s;
  }
  function renderSidoSelect() {
    var sel = $("tvSido");
    if (!sel) return;
    var list = [], seen = {};
    ((D && D.sido) || []).forEach(function (s) { if (!seen[s]) { seen[s] = 1; list.push(s); } });
    REG.forEach(function (r) { if (!seen[r[1]]) { seen[r[1]] = 1; list.push(r[1]); } });
    var html = '<option value="all">전국</option>';
    list.forEach(function (s) { html += '<option value="' + esc(s) + '">' + esc(shortSido(s)) + "</option>"; });
    sel.innerHTML = html;
    if (st.sido !== "all" && list.indexOf(st.sido) < 0) st.sido = "all";
    sel.value = st.sido;
    renderSggSelect();
  }
  function renderSggSelect() {
    var sel = $("tvSgg");
    if (!sel) return;
    var html;
    if (st.sido === "all") {
      html = '<option value="all">전국 시군구</option>';
    } else {
      html = '<option value="all">' + esc(shortSido(st.sido)) + " 전체</option>";
      REG.forEach(function (r) {
        if (r[1] !== st.sido) return;
        html += '<option value="' + esc(r[0]) + '">' + esc(r[2]) + "</option>";
      });
    }
    sel.innerHTML = html;
    var exists = st.sgg === "all" || REG.some(function (r) { return r[0] === st.sgg; });
    if (!exists) st.sgg = "all";
    sel.value = st.sgg;
  }

  /* ── 목록 ── */
  function scope() {
    var k = KIND_IDX[st.kind], q = st.q.toLowerCase(), out = [];
    for (var i = 0; i < ROWS.length; i++) {
      var r = ROWS[i];
      if (r[I.kind] !== k) continue;
      var reg = REG[r[I.sgg]];
      if (!reg) continue;
      if (st.sido !== "all" && reg[1] !== st.sido) continue;
      if (st.sgg !== "all" && reg[0] !== st.sgg) continue;
      if (q && String(r[I.dong]).toLowerCase().indexOf(q) < 0 &&
          String(reg[2]).toLowerCase().indexOf(q) < 0 &&
          String(reg[3]).toLowerCase().indexOf(q) < 0) continue;
      if (!(r[I.t12] > 0 || r[I.tp] > 0)) continue;
      out.push(r);
    }
    return out;
  }

  function calcStats(rows) {
    var t12 = 0, tp = 0, up = 0, active = 0, q1s = [], q2s = [], meds = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      t12 += r[I.t12] || 0;
      tp += r[I.tp] || 0;
      if (r[I.chg] > 0) up++;
      if (r[I.grade] === "활발") active++;
      if (isNum(r[I.q1])) q1s.push(r[I.q1]);
      if (isNum(r[I.q2])) q2s.push(r[I.q2]);
      if (isNum(r[I.med])) meds.push(r[I.med]);
    }
    return {
      dongs: rows.length,
      trades12: t12,
      trades_prev: tp,
      chg_pct: tp ? r1((t12 / tp - 1) * 100) : null,
      dongs_up: up,
      active_dongs: active,
      q1: q1s.length ? r1(pctile(q1s, 0.5)) : null,
      q2: q2s.length ? r1(pctile(q2s, 0.5)) : null,
      med: meds.length ? Math.round(pctile(meds, 0.5)) : null
    };
  }

  function renderStats(s) {
    $("tvStTrades").innerHTML = comma(s.trades12) + "<small>건</small>";
    var cls = s.chg_pct > 0 ? "up" : s.chg_pct < 0 ? "down" : "";
    $("tvStTradesSub").innerHTML = "전년 " + comma(s.trades_prev) + '건 대비 <span class="' + cls + '">' +
      chgText(s.chg_pct) + "</span>";
    var share = s.dongs ? (s.dongs_up / s.dongs * 100) : null;
    $("tvStUp").innerHTML = (share == null ? "—" : share.toFixed(1)) + "<small>%</small>";
    $("tvStUpSub").textContent = comma(s.dongs) + "개 동 중 " + comma(s.dongs_up) + "개 증가 · 활발 " +
      comma(s.active_dongs) + "개";
    $("tvStQ1").innerHTML = (s.q1 == null ? "—" : fmtPpp(s.q1)) + "<small>만/㎡</small>";
    $("tvStQ1Sub").textContent = "동 중위가 중위 " + (s.q2 == null ? "—" : fmtPpp(s.q2) + "만/㎡") +
      " · 매매 중위 " + (s.med == null ? "—" : fmtPriceShort(s.med));
  }

  function listTitle() {
    var kk = KIND_KO[st.kind];
    if (st.sgg !== "all") {
      var r = null;
      for (var i = 0; i < REG.length; i++) if (REG[i][0] === st.sgg) { r = REG[i]; break; }
      return (r ? r[3] : st.sgg) + " · " + kk + " 동별 활발도";
    }
    if (st.sido !== "all") return shortSido(st.sido) + " · " + kk + " 동별 활발도";
    return "전국 TOP 동 · " + kk;
  }

  function sortRows(rows) {
    var k = st.sort;
    return rows.slice().sort(function (x, y) {
      var nx = String(x[I.dong]), ny = String(y[I.dong]);
      if (k === "up" || k === "down") {
        var a = x[I.chg], b = y[I.chg];
        if (a == null && b == null) return (y[I.t12] - x[I.t12]) || nx.localeCompare(ny, "ko");
        if (a == null) return 1;
        if (b == null) return -1;
        return (k === "up" ? b - a : a - b) || (y[I.t12] - x[I.t12]) || nx.localeCompare(ny, "ko");
      }
      if (k === "q1_low") {
        var p = x[I.q1], q = y[I.q1];
        if (p == null && q == null) return (y[I.t12] - x[I.t12]);
        if (p == null) return 1;
        if (q == null) return -1;
        return (p - q) || (y[I.t12] - x[I.t12]);
      }
      return (y[I.t12] - x[I.t12]) || (y[I.tp] - x[I.tp]) || nx.localeCompare(ny, "ko");
    });
  }

  function apply() {
    if (!loaded || !listEl) return;
    var rows = scope();
    renderStats(calcStats(rows));
    if (titleEl) titleEl.textContent = listTitle();
    var list = rows, note = "";
    if (st.sort === "up" || st.sort === "down") {
      list = rows.filter(function (r) { return r[I.t12] >= 5 && r[I.tp] >= 5; });
      note = " · 최근·전년 각 5건↑ 동";
    } else if (st.sort === "q1_low") {
      list = rows.filter(function (r) { return isNum(r[I.q1]) && r[I.t12] >= 5; });
      note = " · 최근 1년 5건↑ 동";
    }
    if (countEl) {
      countEl.textContent = comma(list.length) + "개 동 · " + (SORT_KO[st.sort] || "") + note +
        (st.q ? ' · "' + st.q + '" 검색' : "");
    }
    STORE.list = sortRows(list);
    renderList();
  }

  function sggLabel(idx) { var r = REG[idx]; return r ? r[3] : ""; }

  function rowHtml(r) {
    var idx = r[I.sgg], key = idx + "|" + r[I.bjd];
    var open = selected && selected.key === key;
    var prevZero = (r[I.tp] === 0 && r[I.t12] > 0);
    var sub = st.sgg === "all" ? sggLabel(idx) : (st.kind === "all" ? "" : KIND_KO[st.kind]);
    return '<div class="tv-row" data-key="' + esc(key) + '">' +
      '<button class="tv-row-btn" type="button" aria-expanded="' + (open ? "true" : "false") + '">' +
        '<span class="tv-c1"><b>' + esc(r[I.dong]) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>" +
        '<span class="tv-cell"><i>최근 1년</i><b>' + comma(r[I.t12]) + "</b></span>" +
        '<span class="tv-cell"><i>전년</i><b>' + comma(r[I.tp]) + "</b></span>" +
        '<span class="tv-cell"><i>증감</i>' + chgHtml(r[I.chg], prevZero) + "</span>" +
        '<span class="tv-cell"><i>급매선</i><b class="' + (isNum(r[I.q1]) ? "" : "none") + '">' + fmtPpp(r[I.q1]) + "</b></span>" +
        '<span class="tv-cell"><i>중위가</i><b class="' + (isNum(r[I.med]) ? "" : "none") + '">' + fmtPriceShort(r[I.med]) + "</b></span>" +
        '<span class="tv-badges"><span class="tv-badge ' + gradeCls(r[I.grade]) + '">' + esc(r[I.grade] || "—") + "</span>" +
          '<span class="tv-actslot">' + actBadge(r, LISTINGS[key]) + "</span></span>" +
      "</button>" +
      '<div class="tv-detail" hidden></div>' +
    "</div>";
  }

  function renderList() {
    if (!listEl) return;
    var list = STORE.list, shown = list.slice(0, st.limit);
    if (!shown.length) {
      listEl.innerHTML = '<div class="tv-empty">조건에 맞는 동이 없습니다.<br>검색어를 지우거나 다른 시군구를 골라 보세요.</div>';
      if (moreEl) moreEl.hidden = true;
      return;
    }
    listEl.innerHTML = shown.map(rowHtml).join("");
    if (moreEl) {
      moreEl.hidden = shown.length >= list.length;
      if (!moreEl.hidden) moreEl.textContent = "더 보기 (" + comma(list.length - shown.length) + "개 남음)";
    }
    if (selected) {
      var box = listEl.querySelector('.tv-row[data-key="' + cssEsc(selected.key) + '"]');
      if (box) openDetail(box);
    }
  }

  /* ── 상세 ── */
  function toggleRow(box) {
    var det = box.querySelector(".tv-detail");
    if (!det) return;
    if (!det.hidden) {
      det.hidden = true;
      det.innerHTML = "";
      var b = box.querySelector(".tv-row-btn");
      if (b) b.setAttribute("aria-expanded", "false");
      if (selected && selected.key === box.dataset.key) { selected = null; syncCohortDong(); }
      return;
    }
    openDetail(box);
  }

  function openDetail(box) {
    var key = box.dataset.key, parts = key.split("|");
    var idx = parseInt(parts[0], 10), bjd = parts[1];
    var slot = BYDONG[key];
    var row = slot ? (slot[st.kind] || slot.all) : null;
    if (!row) return;
    [].forEach.call(listEl.querySelectorAll(".tv-detail"), function (d) {
      if (d === box.querySelector(".tv-detail")) return;
      d.hidden = true;
      d.innerHTML = "";
      var sib = d.parentNode.querySelector(".tv-row-btn");
      if (sib) sib.setAttribute("aria-expanded", "false");
    });
    var det = box.querySelector(".tv-detail");
    var btn = box.querySelector(".tv-row-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    selected = { key: key, sggIdx: idx, code: REG[idx][0], bjd: bjd, dong: row[I.dong], sggName: REG[idx][3] };
    det.hidden = false;
    det.innerHTML = detailHtml(row, slot);
    syncCohortDong();
  }

  function detailHtml(row, slot) {
    var idx = row[I.sgg], v = slot ? slot.villa : null, o = slot ? slot.offi : null;
    var byHtml = '<div class="tv-bykind">' +
      "<span>빌라 <b>" + comma(v ? v[I.t12] : 0) + "건</b> " +
        (v ? "<small>" + chgText(v[I.chg], v[I.tp] === 0 && v[I.t12] > 0) + "</small>" : "") + "</span>" +
      "<span>오피스텔 <b>" + comma(o ? o[I.t12] : 0) + "건</b> " +
        (o ? "<small>" + chgText(o[I.chg], o[I.tp] === 0 && o[I.t12] > 0) + "</small>" : "") + "</span>" +
      "<span>최근 3개월 <b>" + comma(row[I.l3]) + "건</b> <small>직전 3개월 " + comma(row[I.p3]) + "건 " +
        (isNum(row[I.mom]) ? chgText(row[I.mom]) : "") + "</small></span>" +
    "</div>";

    var prevZero = (row[I.tp] === 0 && row[I.t12] > 0);
    var ev = '<div class="tv-metrics">' +
      '<div class="tv-metric"><span class="m-label">최근 1년 거래</span><span class="m-val">' + comma(row[I.t12]) + "<small>건</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">전년 (이전 기간)</span><span class="m-val">' + comma(row[I.tp]) + "<small>건</small> <small>" +
        (prevZero ? "신규" : chgText(row[I.chg])) + "</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">급매선 (하위 25%, ㎡당)</span><span class="m-val">' +
        (isNum(row[I.q1]) ? fmtPpp(row[I.q1]) + "<small>만/㎡</small>" : "—") + "</span></div>" +
      '<div class="tv-metric"><span class="m-label">급매선 매매가 (하위 25%)</span><span class="m-val">' + fmtManwon(row[I.p25]) + "</span></div>" +
      '<div class="tv-metric"><span class="m-label">중위가</span><span class="m-val">' + fmtManwon(row[I.med]) +
        (isNum(row[I.q2]) ? "<small>" + fmtPpp(row[I.q2]) + "만/㎡</small>" : "") + "</span></div>" +
      '<div class="tv-metric"><span class="m-label">상단 (상위 25%, ㎡당)</span><span class="m-val">' +
        (isNum(row[I.q3]) ? fmtPpp(row[I.q3]) + "<small>만/㎡</small>" : "—") + "</span></div>" +
      '<div class="tv-metric"><span class="m-label">최근 6개월 vs 직전 6개월</span><span class="m-val">' + comma(row[I.t6]) +
        " vs " + comma(row[I.p6]) + " <small>" + chgText(row[I.chg6]) + "</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">거래 단지 (연 3건↑)</span><span class="m-val">' + comma(row[I.b3]) +
        "<small>곳</small> <small>거래 단지 " + comma(row[I.bld]) + "곳</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">통매매 제외 (최근 1년)</span><span class="m-val">' + comma(row[I.bulk]) +
        "<small>건</small>" + (row[I.bulkp] ? " <small>전년 " + comma(row[I.bulkp]) + "건</small>" : "") + "</span></div>" +
      '<div class="tv-metric"><span class="m-label">중위 전용면적</span><span class="m-val">' +
        (isNum(row[I.area]) ? Number(row[I.area]).toFixed(1) : "—") + "<small>㎡</small></span></div>" +
    "</div>";

    var mv = row[I.m] || [], max = Math.max.apply(null, mv.concat([1]));
    var cols = mv.map(function (n, i) {
      var ym = MONTHS[i] || "";
      var h = n > 0 ? Math.max(6, Math.round(n / max * 100)) : 2;
      var lab = (i === 0 || i === 6 || i === mv.length - 1) ? ym.slice(2, 4) + "." + ym.slice(4) : "";
      return '<span class="tv-bar-col" title="' + esc(ym.slice(0, 4) + "." + ym.slice(4) + " · " + n + "건") + '">' +
        '<span class="tv-bar-val">' + (n || "") + "</span>" +
        '<span class="tv-bar' + (n ? "" : " zero") + '" style="height:' + h + '%"></span>' +
        '<span class="tv-bar-lab">' + esc(lab) + "</span></span>";
    }).join("");
    var trend = '<div class="tv-trend"><span class="tv-trend-title">월별 정상 거래 (최근 12개월)</span>' +
      '<div class="tv-bars">' + cols + "</div></div>";

    var lst = LISTINGS[selected ? selected.key : ""] || null;
    var listing = '<div class="tv-listing"><div class="tv-lrow">' +
      '<label><span>현재 매물 수 (네이버 부동산·아실 확인값)</span>' +
        '<input class="tv-num" data-key="' + esc(selected ? selected.key : "") + '" type="number" inputmode="numeric" min="1" step="1" placeholder="예: 45" value="' +
        (lst ? esc(lst) : "") + '"></label>' +
      actHtml(row, lst) +
      "</div>" +
      '<p class="tv-note">입력한 매물 수는 이 브라우저(localStorage)에 동별로 저장됩니다. ' +
        "활발도(‰) = 최근 1년 정상 거래 ÷ 매물 수 × 1,000 · 1,000‰↑ 활발 / 500‰↑ 보통 / 그 미만 한산.</p></div>";

    return '<div class="tv-dhead"><b>' + esc(row[I.dong]) + '</b><span class="q">' + esc(REG[idx][3]) + "</span>" +
        '<span class="tv-badge ' + gradeCls(row[I.grade]) + '">' + esc(row[I.grade]) + " · 거래량 기준</span></div>" +
      byHtml + ev + trend + listing +
      '<button class="tv-go tv-go-row" type="button">이 동으로 내 물건 판정 →</button>' +
      '<p class="tv-note">' + (isNum(row[I.q1]) ? "" : "최근 1년 정상 거래가 3건 미만이라 급매선·중위가를 표시하지 않습니다. ") +
        "수치는 통매매·공공기관 매입을 뺀 정상 거래 기준입니다.</p>";
  }

  /* ── 내 물건 판정 ── */
  var CLS = { kind: "tv_cohort_kind", area: "tv_cohort_area", year: "tv_cohort_year", price: "tv_cohort_price", bid: "tv_cohort_bid" };
  var cohortSeq = 0, lookupSeq = 0, lastLookup = [], showAllCohort = false;

  function lget(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lset(k, v) { try { if (v === "" || v == null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch (e) {} }
  function val(id) { var e = $(id); return e ? String(e.value == null ? "" : e.value).trim() : ""; }

  function fillCohortFields() {
    $("tvCKind").value = lget(CLS.kind, "villa") || "villa";
    $("tvCArea").value = lget(CLS.area, "");
    $("tvCYear").value = lget(CLS.year, "");
    $("tvCPrice").value = lget(CLS.price, "");
    $("tvCBid").value = lget(CLS.bid, "");
  }
  function saveCohortFields() {
    lset(CLS.kind, val("tvCKind"));
    lset(CLS.area, val("tvCArea"));
    lset(CLS.year, val("tvCYear"));
    lset(CLS.price, val("tvCPrice"));
    lset(CLS.bid, val("tvCBid"));
  }
  function syncCohortDong() {
    var el = $("tvCDong");
    if (!el) return;
    if (selected) {
      el.innerHTML = esc(selected.dong) + ' <span style="font-weight:600;color:var(--muted);font-size:11.5px">' +
        esc(selected.sggName) + "</span>";
    } else {
      el.innerHTML = '<span style="font-weight:600;color:var(--muted);font-size:12.5px">표에서 동을 누르면 그 동 기준으로 판정합니다</span>';
    }
  }
  function openCohort() {
    var card = $("tvCohortCard");
    if (card) {
      card.open = true;
      if (card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (st.kind === "villa" || st.kind === "offi") $("tvCKind").value = st.kind;
    syncCohortDong();
    if (val("tvCArea")) runCohort();
    else if ($("tvCArea").focus) $("tvCArea").focus();
  }

  function loadSgg(code) {
    if (sggCache[code]) return Promise.resolve(sggCache[code]);
    return fetch("data/sgg/" + code + ".json?v=" + BUILD).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (doc) {
      var items = doc.b.map(function (b, i) {
        return {
          i: i, bjd: b[0], dong: b[1], jibun: b[2], name: b[3], kind: b[4],
          year: b[5], area: b[6], t12: b[7], tp: b[8], l3: b[9], p3: b[10], trend: b[11],
          med: b[12], ppp: b[13], last: b[14], bulk: b[15], units: b[16], turn: b[17], meaningful: b[18]
        };
      });
      sggCache[code] = { doc: doc, items: items };
      return sggCache[code];
    });
  }

  function candidates(items, bjd, kind, area, year, price) {
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var b = items[i];
      if (b.kind !== kind) continue;
      if (!(b.t12 >= 1)) continue;
      if (!isNum(b.area)) continue;
      if (b.area < area * 0.8 || b.area > area * 1.2) continue;
      if (year && b.year && Math.abs(b.year - year) > 7) continue;
      if (price && isNum(b.med) && (b.med < price * 0.7 || b.med > price * 1.3)) continue;
      b.same = (b.bjd === bjd);
      out.push(b);
    }
    out.sort(function (x, y) {
      var xm = x.med == null ? -1 : x.med, ym2 = y.med == null ? -1 : y.med;
      return (y.t12 - x.t12) || (ym2 - xm);
    });
    return out;
  }

  function runCohort() {
    var box = $("tvCResult");
    if (!selected) { box.innerHTML = '<p class="tv-note">먼저 위 표에서 동을 눌러 선택해 주세요.</p>'; return; }
    var area = parseFloat(val("tvCArea"));
    if (!area || area <= 0) { box.innerHTML = '<p class="tv-note">전용면적(㎡)을 입력해 주세요.</p>'; return; }
    var kind = val("tvCKind") || "villa";
    var year = parseInt(val("tvCYear"), 10) || null;
    var price = parseInt(String(val("tvCPrice")).replace(/[^0-9]/g, ""), 10) || null;
    var bid = parseInt(String(val("tvCBid")).replace(/[^0-9]/g, ""), 10) || null;
    var jibunQ = val("tvCJibun");
    var my = ++cohortSeq;
    box.innerHTML = '<p class="tv-note">비교군을 계산하는 중…</p>';

    loadSgg(selected.code).then(function (pack) {
      if (my !== cohortSeq) return;
      var j = buildCohort(pack, selected, kind, area, year, price, bid, jibunQ);
      showAllCohort = false;
      renderCohort(j);
    }).catch(function (e) {
      if (my !== cohortSeq) return;
      box.innerHTML = '<p class="tv-note">시군구 단지 데이터를 불러오지 못했습니다. (' + esc(e.message || "오류") + ")</p>";
    });
  }

  function buildCohort(pack, sel, kind, area, year, price, bid, jibunQ) {
    var items = pack.items, months = pack.doc.months || MONTHS;
    var last6 = months.slice(6), prev6 = months.slice(0, 6);
    var cand = candidates(items, sel.bjd, kind, area, year, price);
    var picked = [], used = {}, sameN = 0, sggN = 0;

    function take(arr) {
      var n = 0;
      for (var i = 0; i < arr.length && picked.length < 60; i++) {
        var b = arr[i];
        if (used[b.i]) continue;
        used[b.i] = 1;
        picked.push(b);
        n++;
      }
      return n;
    }
    sameN = take(cand.filter(function (b) { return b.same; }));
    var level = "dong";
    if (picked.length < 8) {
      sggN = take(cand.filter(function (b) { return !b.same; }));
      if (sggN) level = "sgg";
    }

    var deals = pack.doc.d, ids = {};
    picked.forEach(function (b) { ids[b.i] = 1; });
    var tr12 = [], tr6 = [], trp6 = [];
    for (var k = 0; k < deals.length; k++) {
      var d = deals[k];
      if (!ids[d[0]]) continue;
      if (!(d[3] > 0) || !(d[2] > 0)) continue;
      if (d[3] < area * 0.8 || d[3] > area * 1.2) continue;
      var ym = String(d[1]), ppp = d[2] / d[3];
      tr12.push(ppp);
      if (last6.indexOf(ym) >= 0) tr6.push(ppp);
      else if (prev6.indexOf(ym) >= 0) trp6.push(ppp);
    }
    var basis = tr6.length >= 10 ? "6m" : "12m";
    var use = basis === "6m" ? tr6 : tr12;
    var q1 = pctile(use, 0.25), q2 = pctile(use, 0.5), q3 = pctile(use, 0.75);
    var q1_6 = pctile(tr6, 0.25);
    var q1_prev = trp6.length >= 3 ? pctile(trp6, 0.25) : null;
    var q1_chg = (q1_6 != null && q1_prev) ? r1((q1_6 / q1_prev - 1) * 100) : null;

    var t12sum = 0, last3 = 0, prev3 = 0, units = 0, unitsKnown = 0, turns = [], tradesList = [];
    picked.forEach(function (b) {
      t12sum += b.t12 || 0;
      last3 += b.l3 || 0;
      prev3 += b.p3 || 0;
      tradesList.push(b.t12 || 0);
      if (b.units) { units += b.units; unitsKnown++; }
      if (b.turn != null && b.units) turns.push(b.turn);
    });
    var medTrades = tradesList.length ? median(tradesList) : null;
    var medTurn = turns.length ? median(turns) : null;
    var share3 = tradesList.length ? tradesList.filter(function (x) { return x >= 3; }).length / tradesList.length : 0;
    var grade, label;
    if (tradesList.length && (medTrades || 0) <= 1 && share3 < 0.2) { grade = "low"; label = "거래가 드문 편"; }
    else if ((medTrades || 0) >= 3 || ((medTurn || 0) >= 8 && share3 >= 0.4)) { grade = "high"; label = "이 조건대에서 잘 팔리는 편"; }
    else { grade = "mid"; label = "보통"; }

    var q1T = q1 != null ? Math.round(q1 * area) : null;
    var q2T = q2 != null ? Math.round(q2 * area) : null;
    var q3T = q3 != null ? Math.round(q3 * area) : null;
    var priceNote = basis === "6m" ? "최근 6개월 거래 " + tr6.length + "건 기준"
      : "최근 6개월 " + tr6.length + "건(10건 미만) → 최근 12개월 " + tr12.length + "건 기준";

    var verdict = { tier: "", headline: "", reason: "", diff: null };
    var changePct = prev3 ? r1((last3 - prev3) / prev3 * 100) : null;
    if (q1T == null || q2T == null) {
      verdict.tier = "nodata";
      verdict.headline = "조건에 맞는 정상 거래가 없어 가격선을 계산할 수 없습니다";
      verdict.reason = "면적 범위를 넓히거나 매매 기준가를 지우고 다시 판정해 보세요.";
    } else if (bid && bid > 0) {
      var diff = r1((bid / q1T - 1) * 100);
      var tier, vlabel;
      if (bid <= q1T) { tier = "fast"; vlabel = "1~2개월 매도 기대 가능"; }
      else if (bid <= q2T) { tier = "mid"; vlabel = "3~6개월 예상"; }
      else { tier = "slow"; vlabel = "6개월 이상 · 가격 조정 필요"; }
      verdict.tier = tier;
      verdict.headline = "급매선 " + fmtManwon(q1T) + " · 내 가격 " + fmtManwon(bid) + " → " + vlabel;
      verdict.reason = "내 가격이 급매선(하위 25%, " + priceNote + ")보다 " + Math.abs(diff).toFixed(1) + "% " +
        (diff < 0 ? "낮습니다" : diff > 0 ? "높습니다" : "같습니다") +
        ". 비교군 " + picked.length + "곳 정상거래 12개월 " + comma(t12sum) + "건 · 최근 3개월 " + last3 + "건(직전 " +
        prev3 + "건" + (changePct == null ? "" : ", " + (changePct > 0 ? "+" : "") + changePct.toFixed(1) + "%") + ") · " +
        (q1_chg == null ? "급매선 6개월 비교 표본 부족" : "급매선 ㎡당 직전 6개월 대비 " + (q1_chg > 0 ? "+" : "") + q1_chg.toFixed(1) + "%") + ".";
    } else {
      verdict.headline = "급매선 " + fmtManwon(q1T) + " · 중위 " + fmtManwon(q2T) + " · 내 가격을 넣으면 매도 시점을 판정합니다";
      verdict.reason = label + " — 비교군 " + picked.length + "곳 중 최근 12개월 거래 3건 이상 " +
        tradesList.filter(function (x) { return x >= 3; }).length + "곳 · 건물당 중위 " +
        (medTrades == null ? "—" : Math.round(medTrades)) + "건 · " + priceNote + ".";
    }

    /* 내 물건 매칭 */
    var match = null;
    if (jibunQ) {
      var nq = normJibun(jibunQ).toLowerCase(), qq = jibunQ.replace(/\s/g, "").toLowerCase();
      for (var mi = 0; mi < items.length; mi++) {
        var b = items[mi];
        if (b.bjd !== sel.bjd || b.kind !== kind) continue;
        if (normJibun(b.jibun).toLowerCase() === nq ||
            String(b.name || "").replace(/\s/g, "").toLowerCase() === qq) {
          var inC = !!used[b.i];
          var rank = null;
          for (var pi = 0; pi < picked.length; pi++) if (picked[pi].i === b.i) { rank = pi + 1; break; }
          match = {
            name: b.name, jibun: b.jibun, dong: b.dong, area: b.area, year: b.year, units: b.units,
            t12: b.t12, med: b.med, last: b.last, bulk: b.bulk,
            in_cohort: inC, rank: rank, size: picked.length
          };
          break;
        }
      }
    }

    var note = level === "dong"
      ? (sel.dong + " 같은 동만으로 비교군 " + picked.length + "곳")
      : (sameN ? sel.dong + " 같은 동 " + sameN + "곳뿐(8곳 미만) → 같은 시군구 다른 동까지 넓혀 비교군 " + picked.length + "곳"
               : sel.dong + "에서 조건에 맞는 단지가 없어 같은 시군구 다른 동까지 넓혀 비교군 " + picked.length + "곳");

    var invMonths = (t12sum && units) ? r1(units / (t12sum / 12)) : null;

    var rowsOut = picked.slice(0, 40).map(function (b, i) {
      return {
        rank: i + 1, name: b.name, jibun: b.jibun, dong: b.dong, year: b.year, units: b.units,
        area: b.area, t12: b.t12, l3: b.l3, p3: b.p3, trend: b.trend, last: b.last, med: b.med,
        is_match: !!(match && match.jibun === b.jibun && match.name === b.name)
      };
    });

    var drow = BYDONG[sel.key] ? (BYDONG[sel.key][kind] || BYDONG[sel.key].all) : null;
    var kindMatched = !!(BYDONG[sel.key] && BYDONG[sel.key][kind]);

    return {
      sel: sel, kind: kind, area: area, bid: bid,
      scope: { level: level, note: note, same: sameN, sgg: sggN },
      price: { q1: q1, q2: q2, q3: q3, q1T: q1T, q2T: q2T, q3T: q3T, q1_6: q1_6, q1_prev: q1_prev,
               q1_chg: q1_chg, basis: basis, n: use.length, n6: tr6.length, nPrev6: trp6.length, note: priceNote },
      momentum: { last3: last3, prev3: prev3, changePct: changePct },
      inventory: { months: invMonths, units: units, unitsKnown: unitsKnown, trades12: t12sum },
      assess: { grade: grade, label: label, medTrades: medTrades, medTurn: medTurn, share3: share3,
                n3: tradesList.filter(function (x) { return x >= 3; }).length },
      verdict: verdict, match: match, rows: rowsOut, total: picked.length,
      dong: drow, kindMatched: kindMatched
    };
  }

  function renderCohort(j) {
    var box = $("tvCResult");
    var v = j.verdict, p = j.price, mo = j.momentum, inv = j.inventory, a = j.assess;
    var html = '<div class="tv-verdict ' + (v.tier || "") + '">' +
      "<p>" + esc(v.headline) + "</p>" +
      (v.reason ? '<p class="tv-vreason">' + esc(v.reason) + "</p>" : "") +
      (j.match ? '<p class="tv-vreason" style="margin-top:6px"><b>내 물건</b> ' + esc(j.match.name) + " (" +
        esc(j.match.dong) + " " + esc(j.match.jibun) + ") — " +
        (j.match.in_cohort ? "비교군 " + j.match.size + "곳 중 " + j.match.rank + "위 · 최근 12개월 정상거래 " +
          j.match.t12 + "건" : (j.match.bulk ? "통매매 " + j.match.bulk + "건 제외 후 정상거래 없음"
          : (j.match.t12 ? "이번 비교군 조건 밖(면적·연도·가격 차이)" : "최근 12개월 정상 거래 없음"))) + "</p>" : "") +
    "</div>";

    html += '<div class="tv-bykind" style="margin-top:10px"><span>' + esc(a.label) + "</span>" +
      "<span>비교군 <b>" + j.total + "곳</b> 중 거래 3건↑ <b>" + a.n3 + "곳</b></span>" +
      "<span>건물당 중위 <b>" + (a.medTrades == null ? "—" : Math.round(a.medTrades)) + "건</b></span>" +
      (a.medTurn == null ? "" : "<span>중위 회전율 <b>" + a.medTurn.toFixed(1) + "%</b></span>") + "</div>";

    if (j.dong) {
      html += '<div class="tv-bykind"><span>' + esc(j.dong[I.dong]) + " " + esc(j.dong[I.grade]) + "</span>" +
        '<span style="font-weight:600;color:var(--muted)">최근 1년 ' + comma(j.dong[I.t12]) + "건 (전년 " +
        comma(j.dong[I.tp]) + "건 " + chgText(j.dong[I.chg], j.dong[I.tp] === 0 && j.dong[I.t12] > 0) + ") · 급매선 " +
        fmtPpp(j.dong[I.q1]) + "만/㎡ · 중위 " + fmtManwon(j.dong[I.med]) +
        (j.kindMatched ? "" : " (이 유형 거래 없음 · 동 전체 기준)") + "</span></div>";
    }

    html += '<div class="tv-metrics" style="margin-top:10px">' +
      '<div class="tv-metric"><span class="m-label">급매선 (하위 25%)</span><span class="m-val">' + fmtManwon(p.q1T) +
        "<small>㎡당 " + (p.q1 == null ? "—" : p.q1.toFixed(1)) + "만</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">중위 (Q2)</span><span class="m-val">' + fmtManwon(p.q2T) +
        "<small>㎡당 " + (p.q2 == null ? "—" : p.q2.toFixed(1)) + "만</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">상단 (상위 25%)</span><span class="m-val">' + fmtManwon(p.q3T) +
        "<small>㎡당 " + (p.q3 == null ? "—" : p.q3.toFixed(1)) + "만</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">급매선 6개월 흐름</span><span class="m-val">' +
        (p.q1_chg == null ? "—" : (p.q1_chg > 0 ? "+" : "") + p.q1_chg.toFixed(1) + "%") +
        "<small>" + (p.nPrev6 ? p.nPrev6 + "건→" + p.n6 + "건" : "표본 부족") + "</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">최근 3개월 거래</span><span class="m-val">' + comma(mo.last3) +
        "건<small>직전 " + comma(mo.prev3) + "건" + (mo.changePct == null ? "" : " " + (mo.changePct > 0 ? "+" : "") + mo.changePct.toFixed(1) + "%") + "</small></span></div>" +
      '<div class="tv-metric"><span class="m-label">재고 소진 (근사)</span><span class="m-val">' +
        (inv.months == null ? "—" : inv.months.toFixed(1) + "<small>개월</small>") +
        "<small>" + (inv.months == null ? (inv.unitsKnown ? "세대수·거래 부족" : "세대수 미수집") : comma(inv.units) + "세대") + "</small></span></div>" +
    "</div>";

    html += '<p class="tv-note">비교군 범위: ' + esc(j.scope.note) + " · 정상거래 12개월 " + comma(inv.trades12) +
      "건(6개월 " + p.n6 + "건, 가격 표본 " + p.n + "건) · " + esc(p.note) + "</p>";

    if (j.rows.length) {
      html += '<div style="margin-top:10px"><div class="tv-card-head" style="padding:0 0 6px">' +
        '<h3 style="font-size:13px">비교군 순위 · ' + j.total + "곳 (정상 거래 기준)</h3></div>" +
        '<div id="tvCList">' + cohortRowsHtml(j.rows) + "</div>";
      if (j.rows.length > 8) {
        html += '<button class="tv-go" type="button" id="tvCMore" style="margin-top:8px">' +
          (showAllCohort ? "접기" : "비교군 " + j.rows.length + "곳 모두 보기") + "</button>";
      }
      html += "</div>";
    }
    html += '<p class="tv-note">제외 기준: 같은 날 같은 가격 5건↑ · 같은 날 5건↑ · 공공기관 매입 · 2025년 이후 준공 같은 날 3건↑은 ' +
      "거래건수·급매선에서 빠집니다. 정상거래 · 국토부 실거래 기준.</p>";

    box.innerHTML = html;
    var more = $("tvCMore");
    if (more) {
      more.addEventListener("click", function () {
        showAllCohort = !showAllCohort;
        renderCohort(j);
      });
    }
  }

  function cohortRowsHtml(rows) {
    var shown = showAllCohort ? rows : rows.slice(0, 8);
    return shown.map(function (b) {
      var tr = b.trend == null ? "" : " (" + (b.trend > 0 ? "+" : "") + Math.round(b.trend) + "%)";
      return '<div class="tv-crow' + (b.is_match ? " me" : "") + '">' +
        '<div class="rk">' + b.rank + "</div>" +
        "<div><div class=\"nm\">" + esc(b.name) + (b.is_match ? '<span class="tag-me">내 물건</span>' : "") + "</div>" +
        "<small>" + esc(b.jibun) + " · " + (b.year ? b.year + "년" : "연도?") + " · " +
          (isNum(b.area) ? Number(b.area).toFixed(1) : "—") + "㎡" + (b.units ? " · " + b.units + (b.name && /오피스텔/.test(b.name) ? "호" : "세대") : "") + "</small>" +
        '<div class="meta">12개월 <b>' + (b.t12 || 0) + "건</b> · 최근 3개월 " + (b.l3 || 0) + "건 vs 직전 " +
          (b.p3 || 0) + "건" + tr + " · 최근거래 " + esc(b.last || "—") + " · 매매 " + fmtManwon(b.med) + "</div></div>" +
      "</div>";
    }).join("");
  }

  /* ── 지번·단지명 찾기 ── */
  function doLookup() {
    var box = $("tvCMatches");
    var q = val("tvCJibun");
    if (!box) return;
    if (!q || !selected) { box.hidden = true; box.innerHTML = ""; lastLookup = []; return; }
    var kind = val("tvCKind") || "villa";
    var my = ++lookupSeq;
    loadSgg(selected.code).then(function (pack) {
      if (my !== lookupSeq) return;
      var nq = normJibun(q).toLowerCase(), qq = q.replace(/\s/g, "").toLowerCase();
      var hits = pack.items.filter(function (b) {
        if (b.bjd !== selected.bjd || b.kind !== kind) return false;
        return normJibun(b.jibun).toLowerCase() === nq ||
          String(b.jibun || "").indexOf(q) === 0 ||
          String(b.name || "").replace(/\s/g, "").toLowerCase().indexOf(qq) >= 0;
      }).slice(0, 6);
      lastLookup = hits;
      if (!hits.length) { box.hidden = true; box.innerHTML = ""; return; }
      box.hidden = false;
      box.innerHTML = hits.map(function (b, i) {
        return '<button type="button" data-i="' + i + '"><b>' + esc(b.name) +
          ' <small style="font-weight:600;color:var(--muted)">' + esc(b.jibun) + "</small></b>" +
          "<span>" + (b.year || "—") + "년 · " + (isNum(b.area) ? Number(b.area).toFixed(1) : "—") + "㎡ · 정상거래 " +
          b.t12 + "건" + (b.bulk ? " · 통매매 " + b.bulk : "") + "</span></button>";
      }).join("");
    }).catch(function () {});
  }

  function applyLookup(i) {
    var b = lastLookup[i];
    if (!b) return;
    $("tvCJibun").value = (b.jibun || "") + (b.name ? " " + b.name : "");
    if (b.area) $("tvCArea").value = b.area;
    if (b.year) $("tvCYear").value = b.year;
    if (b.med) $("tvCPrice").value = b.med;
    $("tvCMatches").hidden = true;
    saveCohortFields();
    runCohort();
  }

  /* ── 바깥에서 부르는 입구 ── */
  var activated = false;
  function setActive(on) {
    var tv = $("tv");
    if (!tv) return;
    tv.classList.toggle("on", !!on);
    if (!on) return;
    if (!activated) { activated = true; loadListings(); }
    if (!loaded && !failed) loadData();
    else { paintBody(); if (loaded) syncCohortDong(); }
  }

  return { setActive: setActive, load: loadData,
    _t: { st: st, rows: function () { return ROWS; }, regs: function () { return REG; },
          scope: scope, calcStats: calcStats, sortRows: sortRows, buildCohort: buildCohort,
          loadSgg: loadSgg, select: function (o) { selected = o; },
          selected: function () { return selected; }, pctile: pctile } };
})();
