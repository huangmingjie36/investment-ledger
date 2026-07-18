(() => {
  const STORAGE_KEY = "crypto-ledger-v3";
  const OLD_STORAGE_KEY = "crypto-ledger-v2";
  const BACKUP_KEY = "crypto-ledger-backups-v1";
  const LOCK_KEY = "crypto-ledger-lock-v1";
  const SCHEMA_VERSION = 6;
  const RATE_PROVIDERS = [
    {
      url: "https://api.exchangerate-api.com/v4/latest/USD",
      source: "exchangerate-api.com · USD/CNY 估算",
      readRate: (data) => Number(data?.rates?.CNY),
      readDate: (data) => data?.date,
    },
    {
      url: "https://latest.currency-api.pages.dev/v1/currencies/usd.json",
      source: "currency-api.pages.dev · USD/CNY 估算",
      readRate: (data) => Number(data?.usd?.cny),
      readDate: (data) => data?.date,
    },
    {
      url: "https://open.er-api.com/v6/latest/USD",
      source: "open.er-api.com · USD/CNY 估算",
      readRate: (data) => Number(data?.rates?.CNY),
      readDate: (data) => data?.time_last_update_utc,
    },
  ];
  const PLAN = {
    targetU: 1431700,
    targetLabel: "总资产目标 143.17 万 U",
    cadence: "每周一投入，每过一年投资金额提升",
    cryptoFocus: "链上以 larrycopy 为主",
    formula: "年末总资产 = 上年资产 × 1.15 + 当年新增投入 × 1.075",
    formulaNote: "假设年化 15%；新增投入按平均半年收益估算。",
    yearly: [
      { year: 1, weeklyU: 136, fixedAnnualU: 6000, monthlyAvgU: 502, cumulativeU: 6000, totalAssetU: 6500, stage: "起步期" },
      { year: 2, weeklyU: 193, fixedAnnualU: 8600, monthlyAvgU: 715, cumulativeU: 14600, totalAssetU: 16700, stage: "起步期" },
      { year: 3, weeklyU: 275, fixedAnnualU: 12200, monthlyAvgU: 1019, cumulativeU: 26800, totalAssetU: 32300, stage: "成长期" },
      { year: 4, weeklyU: 392, fixedAnnualU: 17500, monthlyAvgU: 1453, cumulativeU: 44300, totalAssetU: 55900, stage: "成长期" },
      { year: 5, weeklyU: 559, fixedAnnualU: 24800, monthlyAvgU: 2071, cumulativeU: 69100, totalAssetU: 91000, stage: "成长期" },
      { year: 6, weeklyU: 935, fixedAnnualU: 42900, monthlyAvgU: 3568, cumulativeU: 112000, totalAssetU: 150700, stage: "加速期" },
      { year: 7, weeklyU: 1090, fixedAnnualU: 53200, monthlyAvgU: 4434, cumulativeU: 165200, totalAssetU: 230700, stage: "加速期" },
      { year: 8, weeklyU: 1210, fixedAnnualU: 60100, monthlyAvgU: 5013, cumulativeU: 225300, totalAssetU: 330200, stage: "加速期" },
      { year: 9, weeklyU: 1310, fixedAnnualU: 65800, monthlyAvgU: 5482, cumulativeU: 291100, totalAssetU: 450600, stage: "加速期" },
      { year: 10, weeklyU: 1399, fixedAnnualU: 70700, monthlyAvgU: 5888, cumulativeU: 361800, totalAssetU: 594400, stage: "加速期" },
      { year: 11, weeklyU: 1399, fixedAnnualU: 72700, monthlyAvgU: 6061, cumulativeU: 434500, totalAssetU: 762100, stage: "冲刺期" },
      { year: 12, weeklyU: 1399, fixedAnnualU: 72700, monthlyAvgU: 6061, cumulativeU: 507200, totalAssetU: 954900, stage: "冲刺期" },
      { year: 13, weeklyU: 1399, fixedAnnualU: 72700, monthlyAvgU: 6061, cumulativeU: 579900, totalAssetU: 1176700, stage: "冲刺期" },
      { year: 14, weeklyU: 1399, fixedAnnualU: 72800, monthlyAvgU: 6061, cumulativeU: 652700, totalAssetU: 1431700, stage: "达成" },
    ],
    stockTargets: [
      { symbol: "TSLA", target: 30 },
      { symbol: "NVDA", target: 30 },
      { symbol: "CRCL", target: 40 },
    ],
  };

  const DEFAULT_STATE = {
    records: [],
    settings: {
      monthlyStockUsd: 0,
      cryptoSharePct: 50,
      stockSharePct: 50,
      transitionMonths: 4,
      transitionMonthlyU: 250,
      startedAt: todayISO(),
    },
    checks: {},
    plan: clonePlan(PLAN),
    rate: {
      cnyPerUsdt: 7.2,
      source: "默认估算",
      updatedAt: "",
    },
  };

  const root = document.getElementById("root");
  if (!root) return;

  let state = loadState();
  let activeScreen = "home";
  let editingRecordId = "";
  let lockState = loadLockState();
  let toastTimer = 0;

  registerServiceWorker();
  refreshRate();
  render();

  function todayISO() {
    const date = new Date();
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function uid() {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved) return normalizeState(saved);

      const old = JSON.parse(localStorage.getItem(OLD_STORAGE_KEY) || "null");
      if (old) return migrateOldState(old);
    } catch (_error) {
      return freshDefaultState();
    }
    return freshDefaultState();
  }

  function normalizeState(saved) {
    return {
      ...freshDefaultState(),
      ...saved,
      settings: { ...freshDefaultState().settings, ...(saved.settings || {}) },
      checks: saved.checks || {},
      plan: normalizePlan(saved.plan),
      rate: { ...freshDefaultState().rate, ...(saved.rate || {}) },
      records: Array.isArray(saved.records) ? saved.records : [],
    };
  }

  function migrateOldState(old) {
    const base = normalizeState(old);
    base.records = (old.records || []).map((record) => ({
      ...record,
      market: record.market || "crypto",
      amountU: Number(record.amountU ?? record.amount ?? 0),
      amountCny: Number(record.amountCny ?? 0),
      rateCnyPerUsdt: Number(record.rateCnyPerUsdt || base.rate.cnyPerUsdt),
      asset: record.asset || "USDT",
    }));
    return base;
  }

  function freshDefaultState() {
    return {
      records: [],
      settings: {
        monthlyStockUsd: DEFAULT_STATE.settings.monthlyStockUsd,
        cryptoSharePct: DEFAULT_STATE.settings.cryptoSharePct,
        stockSharePct: DEFAULT_STATE.settings.stockSharePct,
        transitionMonths: DEFAULT_STATE.settings.transitionMonths,
        transitionMonthlyU: DEFAULT_STATE.settings.transitionMonthlyU,
        startedAt: todayISO(),
      },
      checks: {},
      plan: clonePlan(PLAN),
      rate: { ...DEFAULT_STATE.rate },
    };
  }

  function dayBefore(dateText) {
    const date = startOfDay(new Date(dateText || todayISO()));
    date.setDate(date.getDate() - 1);
    return formatDate(date);
  }

  function clonePlan(plan) {
    return JSON.parse(JSON.stringify(plan));
  }

  function activePlan() {
    return normalizePlan(state.plan);
  }

  function normalizePlan(plan) {
    const base = clonePlan(PLAN);
    if (!plan || typeof plan !== "object") return base;

    const yearly = Array.isArray(plan.yearly)
      ? base.yearly.map((row, index) => ({
          ...row,
          ...(plan.yearly[index] || {}),
          year: row.year,
          weeklyU: Number(plan.yearly[index]?.weeklyU ?? row.weeklyU),
          fixedAnnualU: Number(plan.yearly[index]?.fixedAnnualU ?? row.fixedAnnualU ?? plan.yearly[index]?.cumulativeU ?? row.cumulativeU),
          monthlyAvgU: Number(plan.yearly[index]?.monthlyAvgU ?? row.monthlyAvgU),
          cumulativeU: Number(plan.yearly[index]?.cumulativeU ?? row.cumulativeU),
          totalAssetU: Number(plan.yearly[index]?.totalAssetU ?? row.totalAssetU),
          stage: String(plan.yearly[index]?.stage || row.stage),
        }))
      : base.yearly;

    const stockTargets = Array.isArray(plan.stockTargets) && plan.stockTargets.length
      ? plan.stockTargets.map((target) => ({
          symbol: String(target.symbol || "").trim().toUpperCase() || "OTHER",
          target: Number(target.target || 0),
        }))
      : base.stockTargets;

    return {
      ...base,
      ...plan,
      targetU: Number(plan.targetU || yearly[yearly.length - 1].totalAssetU || base.targetU),
      yearly,
      stockTargets,
    };
  }

  function saveState() {
    createBackupSnapshot();
    state.schemaVersion = SCHEMA_VERSION;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function saveStateWithoutSnapshot() {
    state.schemaVersion = SCHEMA_VERSION;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function createBackupSnapshot() {
    try {
      const current = localStorage.getItem(STORAGE_KEY);
      if (!current) return;
      const backups = JSON.parse(localStorage.getItem(BACKUP_KEY) || "[]");
      backups.unshift({
        createdAt: new Date().toISOString(),
        state: JSON.parse(current),
      });
      localStorage.setItem(BACKUP_KEY, JSON.stringify(backups.slice(0, 8)));
    } catch (_error) {
      // Local snapshots are helpful, but never block the main save path.
    }
  }

  function latestBackup() {
    try {
      const backups = JSON.parse(localStorage.getItem(BACKUP_KEY) || "[]");
      return backups[0] || null;
    } catch (_error) {
      return null;
    }
  }

  function loadLockState() {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCK_KEY) || "null");
      if (!saved?.pinHash) return { enabled: false, unlocked: true, pinHash: "" };
      return { enabled: true, unlocked: false, pinHash: saved.pinHash };
    } catch (_error) {
      return { enabled: false, unlocked: true, pinHash: "" };
    }
  }

  function saveLockState() {
    if (!lockState.enabled || !lockState.pinHash) {
      localStorage.removeItem(LOCK_KEY);
      return;
    }
    localStorage.setItem(LOCK_KEY, JSON.stringify({ pinHash: lockState.pinHash }));
  }

  function hashPin(pin) {
    let hash = 2166136261;
    for (let index = 0; index < pin.length; index += 1) {
      hash ^= pin.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  async function refreshRate() {
    for (const provider of RATE_PROVIDERS) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 6000);

      try {
        const response = await fetch(provider.url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("rate request failed");
        const data = await response.json();
        const cny = provider.readRate(data);
        if (!cny) throw new Error("missing CNY");
        state.rate = {
          cnyPerUsdt: cny,
          source: provider.source,
          updatedAt: provider.readDate(data) || new Date().toISOString(),
        };
        saveStateWithoutSnapshot();
        render();
        return;
      } catch (_error) {
        // Try the next provider so the converter works across more networks.
      } finally {
        window.clearTimeout(timeout);
      }
    }

    render();
  }

  function money(value, unit = "USDT", digits = 2) {
    return `${Number(value || 0).toLocaleString("zh-CN", {
      maximumFractionDigits: digits,
    })} ${unit}`;
  }

  function percent(value) {
    return `${Number(value || 0).toFixed(1)}%`;
  }

  function cnyToUsdt(cny, rate = state.rate.cnyPerUsdt) {
    return rate > 0 ? Number(cny || 0) / rate : 0;
  }

  function usdtToCny(usdt, rate = state.rate.cnyPerUsdt) {
    return Number(usdt || 0) * rate;
  }

  function investmentSummary() {
    const plan = activePlan();
    const finalRow = plan.yearly[plan.yearly.length - 1] || {};
    const finalPrincipalU = Number(finalRow.cumulativeU || 0);
    const finalAssetU = Number(finalRow.totalAssetU || plan.targetU || 0);
    return {
      finalPrincipalU,
      finalAssetU,
      profitU: Math.max(0, finalAssetU - finalPrincipalU),
    };
  }

  function allTotals() {
    const crypto = cryptoTotals();
    const stocks = stockTotals();
    return {
      crypto,
      stocks,
      totalCny: usdtToCny(crypto.totalU) + stocks.netUsd * state.rate.cnyPerUsdt,
      targetProgress: activePlan().targetU > 0 ? ((crypto.buyU + stocks.buyUsd) / activePlan().targetU) * 100 : 0,
    };
  }

  function cryptoTotals() {
    const records = state.records.filter((record) => record.market === "crypto");
    const sum = (type) =>
      records
        .filter((record) => record.type === type)
        .reduce((total, record) => total + Number(record.amountU || 0), 0);
    const depositU = sum("deposit");
    const withdrawU = sum("withdraw");
    const buyU = sum("buy");
    const initialU = records
      .filter((record) => record.source === "initial-holding")
      .reduce((total, record) => total + Number(record.amountU || 0), 0);
    const activeBuyU = Math.max(0, buyU - initialU);
    const availableU = depositU - withdrawU - activeBuyU;
    return {
      depositU,
      withdrawU,
      buyU,
      initialU,
      netU: depositU - withdrawU,
      totalU: buyU + availableU,
      availableU,
      deployedRatio: depositU > 0 ? (activeBuyU / depositU) * 100 : 0,
      records,
    };
  }

  function stockTotals() {
    const records = state.records.filter((record) => record.market === "stocks");
    const buyUsd = records
      .filter((record) => record.type === "buy")
      .reduce((total, record) => total + Number(record.amountUsd || 0), 0);
    const sellUsd = records
      .filter((record) => record.type === "sell")
      .reduce((total, record) => total + Number(record.amountUsd || 0), 0);
    return {
      buyUsd,
      sellUsd,
      netUsd: buyUsd - sellUsd,
      records,
    };
  }

  function buyTotalsByAsset(market) {
    const map = new Map();
    state.records
      .filter((record) => record.market === market && record.type === "buy")
      .forEach((record) => {
        const key = (record.asset || "未分类").trim().toUpperCase();
        const amount = market === "stocks" ? Number(record.amountUsd || 0) : Number(record.amountU || 0);
        map.set(key, (map.get(key) || 0) + amount);
      });
    return map;
  }

  function currentWeekKey() {
    const date = new Date();
    const yearStart = new Date(date.getFullYear(), 0, 1);
    const dayOffset = Math.floor((date - yearStart) / 86400000);
    const week = Math.ceil((dayOffset + yearStart.getDay() + 1) / 7);
    return `${date.getFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  function currentMonthKey() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }

  function cryptoPlanNeededU() {
    const start = new Date(state.settings.startedAt || todayISO());
    const now = new Date();
    const weeks = Math.max(1, Math.floor((startOfDay(now) - startOfDay(start)) / 604800000) + 1);
    let total = 0;
    for (let index = 0; index < weeks; index += 1) {
      total += plannedAmountForWeek(index);
    }
    return total;
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function currentPlanWeek() {
    const start = startOfDay(new Date(state.settings.startedAt || todayISO()));
    const now = startOfDay(new Date());
    const weekIndex = Math.max(0, Math.floor((now - start) / 604800000));
    const transition = transitionPlan();
    const formalWeekIndex = Math.max(0, weekIndex - transition.weeks);
    const isTransition = weekIndex < transition.weeks;
    const yearIndex = isTransition ? 0 : Math.floor(formalWeekIndex / 52);
    const weekInYear = isTransition ? weekIndex + 1 : (formalWeekIndex % 52) + 1;
    const amountU = plannedAmountForWeek(weekIndex);
    const weekStart = new Date(start);
    weekStart.setDate(start.getDate() + weekIndex * 7);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    return {
      weekIndex,
      yearIndex,
      weekInYear,
      amountU,
      amountCny: usdtToCny(amountU),
      start: formatDate(weekStart),
      end: formatDate(weekEnd),
      isTransition,
      transitionMonth: isTransition ? Math.floor(weekIndex / 4.345) + 1 : 0,
      phaseLabel: isTransition ? `过渡期 · 第 ${Math.floor(weekIndex / 4.345) + 1} 月` : `正式计划 · 第 ${yearIndex + 1} 年`,
      formalWeekIndex,
      row: activePlan().yearly[Math.min(yearIndex, activePlan().yearly.length - 1)],
    };
  }

  function weeklyAllocation() {
    const week = currentPlanWeek();
    const cryptoShare = Number(state.settings.cryptoSharePct ?? 50);
    const stockShare = Number(state.settings.stockSharePct ?? 50);
    const totalShare = cryptoShare + stockShare || 100;
    const cryptoU = week.amountU * (cryptoShare / totalShare);
    const stockUsd = week.amountU * (stockShare / totalShare);
    return {
      totalU: week.amountU,
      cryptoU,
      stockUsd,
      cryptoShare,
      stockShare,
      cryptoCny: usdtToCny(cryptoU),
      stockCny: stockUsd * state.rate.cnyPerUsdt,
    };
  }

  function plannedAmountForWeek(weekIndex) {
    const transition = transitionPlan();
    if (weekIndex < transition.weeks) return transition.weeklyU;
    const formalWeekIndex = Math.max(0, weekIndex - transition.weeks);
    const yearIndex = Math.floor(formalWeekIndex / 52);
    const row = activePlan().yearly[Math.min(yearIndex, activePlan().yearly.length - 1)];
    return row.weeklyU;
  }

  function transitionPlan() {
    const months = Math.max(0, Number(state.settings.transitionMonths ?? 0));
    const monthlyU = Math.max(0, Number(state.settings.transitionMonthlyU ?? 0));
    const weeks = Math.round(months * 4.345);
    return {
      months,
      monthlyU,
      weeks,
      weeklyU: weeks > 0 ? monthlyU / 4.345 : 0,
    };
  }

  function currentWeekCryptoU() {
    const plan = currentPlanWeek();
    return state.records
      .filter((record) => {
        if (record.market !== "crypto" || record.type !== "buy") return false;
        return record.date >= plan.start && record.date <= plan.end;
      })
      .reduce((total, record) => total + Number(record.amountU || 0), 0);
  }

  function currentWeekStockUsd() {
    const plan = currentPlanWeek();
    return state.records
      .filter((record) => {
        if (record.market !== "stocks" || record.type !== "buy") return false;
        return record.date >= plan.start && record.date <= plan.end;
      })
      .reduce((total, record) => total + Number(record.amountUsd || 0), 0);
  }

  function formatDate(date) {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function stageClass(stage) {
    if (stage === "起步期") return "stage-start";
    if (stage === "成长期") return "stage-grow";
    if (stage === "加速期") return "stage-fast";
    if (stage === "冲刺期") return "stage-sprint";
    if (stage === "达成") return "stage-done";
    return "stage-neutral";
  }

  function render() {
    if (lockState.enabled && !lockState.unlocked) {
      root.innerHTML = lockScreen();
      bindLockEvents();
      return;
    }
    const totals = allTotals();
    root.innerHTML = `
      <main class="phone-app">
        ${hero(totals)}
        ${homeScreen(totals)}
        ${cryptoScreen(totals.crypto)}
        ${stocksScreen(totals.stocks)}
        ${reviewScreen(totals)}
      </main>
      <nav class="bottom-nav" aria-label="底部导航">
        <div class="bottom-nav-inner">
          ${navButton("home", "首页")}
          ${navButton("crypto", "币圈")}
          ${navButton("stocks", "美股")}
          ${navButton("review", "复盘")}
        </div>
      </nav>
      ${editRecordModal()}
      <div id="toast" class="toast" role="status"></div>
    `;
    bindEvents();
  }

  function lockScreen() {
    return `
      <main class="phone-app lock-app">
        <section class="lock-panel">
          <p class="eyebrow">Investment Ledger</p>
          <h1>投资总账已锁定</h1>
          <p>输入本机密码后查看记录。密码只保存在当前设备浏览器里。</p>
          <form id="unlock-form" class="form-grid">
            <div class="field">
              <label for="unlock-pin">本机密码</label>
              <input id="unlock-pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" required />
            </div>
            <button class="primary-button" type="submit">解锁</button>
          </form>
          <div id="toast" class="toast" role="status"></div>
        </section>
      </main>
    `;
  }

  function hero(totals) {
    const week = currentPlanWeek();
    const allocation = weeklyAllocation();
    return `
      <section class="hero">
        <div>
          <p class="eyebrow">Investment Ledger</p>
          <h1>投资总账</h1>
          <p class="hero-copy">本周总目标 ${money(week.amountU, "USDT")}：币圈 ${money(allocation.cryptoU, "USDT")}，美股 ${money(allocation.stockUsd, "USD")}。</p>
        </div>
        <div class="hero-card">
          <span>估算总投入</span>
          <strong>${money(totals.totalCny, "CNY", 0)}</strong>
          <div class="hero-stats">
            <div class="stat-tile"><b>${money(totals.crypto.totalU, "USDT")}</b><small>币圈合计</small></div>
            <div class="stat-tile"><b>${money(totals.stocks.netUsd, "USD")}</b><small>美股净买入</small></div>
            <div class="stat-tile"><b>${percent(totals.targetProgress)}</b><small>U 目标</small></div>
          </div>
        </div>
      </section>
    `;
  }

  function navButton(screen, label) {
    return `<button class="nav-button ${activeScreen === screen ? "is-active" : ""}" data-screen="${screen}">${label}</button>`;
  }

  function homeScreen(totals) {
    const plan = activePlan();
    const week = currentPlanWeek();
    const weekDone = currentWeekCryptoU();
    const stockDone = currentWeekStockUsd();
    const allocation = weeklyAllocation();
    const cryptoGap = Math.max(0, allocation.cryptoU - weekDone);
    const stockGap = Math.max(0, allocation.stockUsd - stockDone);
    return `
      <section class="screen ${activeScreen === "home" ? "is-active" : ""}" data-panel="home">
        <div class="panel action-panel">
          <div class="section-title">
            <div>
              <h2>这周必须投</h2>
              <p>${week.phaseLabel} · 第 ${week.weekInYear} 周 · ${week.row.stage} · ${week.start} 至 ${week.end}</p>
            </div>
            <span class="pill">周提醒</span>
          </div>
          <strong class="focus-number">${money(week.amountU, "USDT")}</strong>
          <p class="focus-copy">${week.isTransition ? `先按过渡期走：每月约 ${money(transitionPlan().monthlyU, "USDT")}，不用一上来硬顶正式计划。` : "本周检查的是“投出去”，不是“必须换 U”。工资到账后可以一次买够一个月的 U，再按周执行。"}</p>
          <div class="mini-targets">
            <div><span>币圈应投 ${money(allocation.cryptoU, "USDT")}</span><b>${money(cryptoGap, "USDT")}</b><small>已投 ${money(weekDone, "USDT")}</small></div>
            <div><span>美股应投 ${money(allocation.stockUsd, "USD")}</span><b>${money(stockGap, "USD")}</b><small>已投 ${money(stockDone, "USD")}</small></div>
          </div>
        </div>

        <div class="panel rate-panel">
          <div class="section-title">
            <div>
              <h2>今天换 U</h2>
              <p>输入人民币，自动估算并记录买到多少 U。</p>
            </div>
            <span class="pill">${money(state.rate.cnyPerUsdt, "CNY/U", 4)}</span>
          </div>
          <form id="home-deposit-form" class="form-grid">
            <div class="two-col">
              <div class="field">
                <label for="home-cny">人民币金额</label>
                <input id="home-cny" name="amountCny" type="number" min="0" step="0.01" placeholder="例如 2000" required />
              </div>
              <div class="field">
                <label for="home-usdt">估算 USDT</label>
                <input id="home-usdt" name="amountU" type="number" min="0" step="0.0001" placeholder="自动计算" required />
              </div>
            </div>
            <button class="primary-button" type="submit">记录这笔换 U</button>
          </form>
          <div class="rate-line">
            <span>${state.rate.source}</span>
            <button class="ghost-button compact" id="refresh-rate" type="button">刷新</button>
          </div>
          <p class="hint">实际 OTC 成交价会包含渠道溢价和手续费，这里用于记账估算。</p>
        </div>

        <div class="panel">
          <div class="section-title">
            <div>
              <h2>资产汇总</h2>
              <p>币圈和美股一起看。</p>
            </div>
          </div>
          <div class="summary-grid">
            <div class="summary-card"><span>币圈合计</span><strong>${money(totals.crypto.totalU, "USDT")}</strong><small>已投 + 可用资金池</small></div>
            <div class="summary-card"><span>美股净买入</span><strong>${money(totals.stocks.netUsd, "USD")}</strong><small>约 ${money(totals.stocks.netUsd * state.rate.cnyPerUsdt, "CNY", 0)}</small></div>
            <div class="summary-card wide"><span>合计估算</span><strong>${money(totals.totalCny, "CNY", 0)}</strong><small>按当前 USD/CNY 估算，不代表实时账户市值。</small></div>
          </div>
        </div>

        <details class="collapse-panel">
          <summary>计划摘要</summary>
          <div class="section-title">
            <div>
              <p>来自你的 Word 投资计划。</p>
            </div>
          </div>
          <ul class="plan-text">
            <li>${escapeHtml(plan.cadence)}</li>
            <li>正式计划前先走 ${transitionPlan().months} 个月过渡期：每月约 ${money(transitionPlan().monthlyU, "USDT")}。</li>
            <li>${escapeHtml(plan.cryptoFocus)}</li>
            <li>${escapeHtml(plan.targetLabel)}；第 ${plan.yearly.length} 年达成。</li>
            <li>美股：${plan.stockTargets.map((item) => `${item.symbol} ${item.target}%`).join("，")}。</li>
          </ul>
        </details>
      </section>
    `;
  }

  function cryptoScreen(t) {
    const records = sortedRecords("crypto");
    const week = currentPlanWeek();
    return `
      <section class="screen ${activeScreen === "crypto" ? "is-active" : ""}" data-panel="crypto">
        <div class="panel">
          <div class="section-title">
            <div>
              <h2>币圈操作</h2>
              <p>记录投出去的 U，或者迫不得已卖 U 出金生活。</p>
            </div>
            <span class="pill">1U≈${money(state.rate.cnyPerUsdt, "CNY", 4)}</span>
          </div>
          <form id="crypto-form" class="form-grid">
            <div class="two-col">
              <div class="field">
                <label for="crypto-type">类型</label>
                <select id="crypto-type" name="type">
                  <option value="buy">买入投资品</option>
                  <option value="withdraw">卖 U 出金 / 生活支出</option>
                </select>
              </div>
              <div class="field">
                <label for="crypto-date">日期</label>
                <input id="crypto-date" name="date" type="date" value="${todayISO()}" required />
              </div>
            </div>
            <div class="two-col">
              <div class="field">
                <label for="crypto-usdt">USDT 金额</label>
                <input id="crypto-usdt" name="amountU" type="number" min="0" step="0.0001" placeholder="例如 136" required />
              </div>
              <div class="field">
                <label for="crypto-cny">折合人民币</label>
                <input id="crypto-cny" name="amountCny" type="number" min="0" step="0.01" placeholder="自动估算" required />
              </div>
            </div>
            <div class="field">
              <label for="crypto-asset">资产 / 备注</label>
              <input id="crypto-asset" name="asset" type="text" placeholder="larrycopy / BTC / 生活出金" />
            </div>
            <p class="hint">本周计划投 ${money(week.amountU, "USDT")}。如果卖 U 生活，这里会记入累计出金。</p>
            <button class="primary-button" type="submit">保存币圈记录</button>
          </form>
        </div>

        <div class="panel">
          <div class="section-title">
            <div><h3>币圈概览</h3><p>只统计币圈资金。</p></div>
          </div>
          <div class="summary-grid">
            <div class="summary-card"><span>初始持仓</span><strong>${money(t.initialU, "USDT")}</strong><small>已并入累计买入</small></div>
            <div class="summary-card"><span>累计入金</span><strong>${money(t.depositU, "USDT")}</strong></div>
            <div class="summary-card"><span>累计出金</span><strong>${money(t.withdrawU, "USDT")}</strong></div>
            <div class="summary-card"><span>资金池余额</span><strong>${money(t.availableU, "USDT")}</strong><small>可继续按周投入</small></div>
            <div class="summary-card wide"><span>已投投资品</span><strong>${money(t.buyU, "USDT")}</strong><small>新买入 / 入金：${percent(t.deployedRatio)}</small></div>
          </div>
        </div>

        ${recordPanel("币圈记录", records)}
      </section>
    `;
  }

  function stocksScreen(t) {
    return `
      <section class="screen ${activeScreen === "stocks" ? "is-active" : ""}" data-panel="stocks">
        <div class="panel">
          <div class="section-title">
            <div>
              <h2>美股记账</h2>
              <p>TSLA / NVDA / CRCL 单独记录。</p>
            </div>
            <span class="pill">USD</span>
          </div>
          <form id="stock-form" class="form-grid">
            <div class="two-col">
              <div class="field">
                <label for="stock-type">类型</label>
                <select id="stock-type" name="type">
                  <option value="buy">买入</option>
                  <option value="sell">卖出</option>
                </select>
              </div>
              <div class="field">
                <label for="stock-date">日期</label>
                <input id="stock-date" name="date" type="date" value="${todayISO()}" required />
              </div>
            </div>
            <div class="two-col">
              <div class="field">
                <label for="stock-asset">标的</label>
                <select id="stock-asset" name="asset">
                  ${activePlan().stockTargets.map((item) => `<option value="${escapeHtml(item.symbol)}">${escapeHtml(item.symbol)}</option>`).join("")}
                  <option value="OTHER">其他</option>
                </select>
              </div>
              <div class="field">
                <label for="stock-usd">美元金额</label>
                <input id="stock-usd" name="amountUsd" type="number" min="0" step="0.01" placeholder="例如 300" required />
              </div>
            </div>
            <button class="primary-button" type="submit">保存美股记录</button>
          </form>
        </div>

        <div class="panel">
          <div class="section-title">
            <div><h3>美股概览</h3><p>单独看美元投入。</p></div>
          </div>
          <div class="summary-grid">
            <div class="summary-card"><span>累计买入</span><strong>${money(t.buyUsd, "USD")}</strong></div>
            <div class="summary-card"><span>累计卖出</span><strong>${money(t.sellUsd, "USD")}</strong></div>
            <div class="summary-card wide"><span>净买入</span><strong>${money(t.netUsd, "USD")}</strong><small>约 ${money(t.netUsd * state.rate.cnyPerUsdt, "CNY", 0)}</small></div>
          </div>
        </div>

        <div class="panel">
          <div class="section-title">
            <div><h3>目标配比</h3><p>按已记录买入金额估算。</p></div>
          </div>
          <div class="asset-list">${stockAssetRows()}</div>
        </div>

        ${recordPanel("美股记录", sortedRecords("stocks"))}
      </section>
    `;
  }

  function reviewScreen(totals) {
    const neededU = cryptoPlanNeededU();
    const actualU = totals.crypto.buyU + totals.stocks.buyUsd;
    const week = currentPlanWeek();
    const weekDone = currentWeekCryptoU();
    const stockDone = currentWeekStockUsd();
    const allocation = weeklyAllocation();
    const weekKey = currentWeekKey();
    const monthKey = currentMonthKey();
    const plan = activePlan();
    const planSummary = investmentSummary();
    return `
      <section class="screen ${activeScreen === "review" ? "is-active" : ""}" data-panel="review">
        <div class="panel action-panel">
          <div class="section-title">
            <div>
              <h2>本周硬目标</h2>
              <p>${week.phaseLabel} · ${week.start} 至 ${week.end}，不要让定投断掉。</p>
            </div>
            <span class="pill">第 ${week.weekInYear} 周</span>
          </div>
          <strong class="focus-number">${money(week.amountU, "USDT")}</strong>
          <p class="focus-copy">${week.isTransition ? `过渡期按每月 ${money(transitionPlan().monthlyU, "USDT")} 控制强度，先养成节奏。` : "按正式计划执行。"} 币圈 ${money(allocation.cryptoU, "USDT")}，美股 ${money(allocation.stockUsd, "USD")}。这里看的是执行买入，不是本周必须入金。</p>
          <div class="mini-targets">
            <div><span>币圈还差</span><b>${money(Math.max(0, allocation.cryptoU - weekDone), "USDT")}</b><small>已投 ${money(weekDone, "USDT")}</small></div>
            <div><span>美股还差</span><b>${money(Math.max(0, allocation.stockUsd - stockDone), "USD")}</b><small>已投 ${money(stockDone, "USD")}</small></div>
          </div>
        </div>

        <div class="panel">
          <div class="section-title">
            <div>
              <h2>累计复盘</h2>
              <p>检查从开始执行到现在有没有落下。</p>
            </div>
            <span class="pill">${weekKey}</span>
          </div>
          <div class="summary-grid">
            <div class="summary-card"><span>累计应投入</span><strong>${money(neededU, "USDT")}</strong><small>按计划总额</small></div>
            <div class="summary-card"><span>累计实际投入</span><strong>${money(actualU, "USDT")}</strong><small>币圈买入 + 美股买入</small></div>
            <div class="summary-card wide">
              <span>差额</span>
              <strong>${money(Math.max(0, neededU - actualU), "USDT")}</strong>
              <small>${actualU >= neededU ? "当前投入节奏达标。" : "低于计划节奏，下一次复盘重点检查原因。"}</small>
            </div>
          </div>
        </div>

        <details class="collapse-panel">
          <summary>复利口径</summary>
          <div class="section-title">
            <div><h3>复利口径</h3><p>用于理解这张 14 年表怎么推出来。</p></div>
          </div>
          <div class="formula-card">
            <strong>${escapeHtml(plan.formula)}</strong>
            <span>${escapeHtml(plan.formulaNote)}</span>
          </div>
          <p class="hint">按逐月/逐周定投口径校正：年底固定投金额代表年度水平，不代表全年一次性投入。</p>
        </details>

        <details class="collapse-panel">
          <summary>长期测算</summary>
          <div class="summary-grid">
          <div class="summary-card"><span>最终累计本金</span><strong>${money(planSummary.finalPrincipalU / 10000, "万U", 2)}</strong></div>
          <div class="summary-card"><span>第 ${plan.yearly.length} 年总资产</span><strong>${money(planSummary.finalAssetU / 10000, "万U", 2)}</strong></div>
          <div class="summary-card wide"><span>总浮盈估算</span><strong>${money(planSummary.profitU / 10000, "万U", 2)}</strong><small>数字为测算，不代表收益承诺。</small></div>
          </div>
        </details>

        <div class="panel">
          <div class="section-title">
            <div><h3>计划参数</h3><p>用于自动判断每周、每月是否够量。</p></div>
          </div>
          <form id="settings-form" class="form-grid">
            <div class="two-col">
              <div class="field">
                <label for="started-at">开始执行日</label>
                <input id="started-at" name="startedAt" type="date" value="${state.settings.startedAt}" />
              </div>
              <div class="field">
                <label for="monthly-stock-usd">每月美股计划</label>
                <input id="monthly-stock-usd" name="monthlyStockUsd" type="number" min="0" step="1" value="${state.settings.monthlyStockUsd}" />
              </div>
            </div>
            <div class="two-col">
              <div class="field">
                <label for="crypto-share-pct">币圈占比</label>
                <input id="crypto-share-pct" name="cryptoSharePct" type="number" min="0" max="100" step="1" value="${state.settings.cryptoSharePct}" />
              </div>
              <div class="field">
                <label for="stock-share-pct">美股占比</label>
                <input id="stock-share-pct" name="stockSharePct" type="number" min="0" max="100" step="1" value="${state.settings.stockSharePct}" />
              </div>
            </div>
            <div class="two-col">
              <div class="field">
                <label for="transition-months">过渡期月数</label>
                <input id="transition-months" name="transitionMonths" type="number" min="0" step="1" value="${state.settings.transitionMonths}" />
              </div>
              <div class="field">
                <label for="transition-monthly-u">过渡期每月U</label>
                <input id="transition-monthly-u" name="transitionMonthlyU" type="number" min="0" step="1" value="${state.settings.transitionMonthlyU}" />
              </div>
            </div>
            <button class="primary-button" type="submit">更新计划</button>
          </form>
        </div>

        <details class="collapse-panel">
          <summary>14 年投入表</summary>
          <div class="section-title">
            <div><h3>14 年投入表</h3><p>按你新版计划图的字段展示，当前年份高亮。</p></div>
          </div>
          <div class="stage-lane">${stageLane()}</div>
          <div class="plan-table">${planRows()}</div>
        </details>

        <details class="collapse-panel">
          <summary>调整 14 年计划</summary>
          <div class="section-title">
            <div><h3>调整计划</h3><p>以后想改每周 U 数或阶段，直接在手机里保存。</p></div>
          </div>
          <form id="plan-editor-form" class="form-grid">
            <div class="plan-editor">${planEditorRows()}</div>
            <button class="primary-button" type="submit">保存 14 年计划</button>
          </form>
        </details>

        <details class="collapse-panel">
          <summary>调整美股比例</summary>
          <div class="section-title">
            <div><h3>调整美股比例</h3><p>比例可以随时改，首页和美股页会跟着更新。</p></div>
            <span class="pill">合计 ${stockTargetTotal()}%</span>
          </div>
          <form id="stock-target-form" class="form-grid">
            <div class="target-editor">${stockTargetEditorRows()}</div>
            <button class="primary-button" type="submit">保存美股比例</button>
          </form>
        </details>

        <div class="panel">
          <div class="section-title">
            <div><h3>本周清单</h3><p>围绕“买够、配比、记录完整”。</p></div>
          </div>
          <div class="checklist">
            ${checkItem(`${weekKey}:cash-ready`, "确认资金准备", `可以本周换 U，也可以工资到账后一次准备一个月。当前资金池 ${money(totals.crypto.availableU, "USDT")}。`)}
            ${checkItem(`${weekKey}:crypto-buy`, "完成币圈买入", `本周币圈目标 ${money(allocation.cryptoU, "USDT")}，链上优先 larrycopy。`)}
            ${checkItem(`${weekKey}:stock-buy`, "完成美股买入", `本周美股目标 ${money(allocation.stockUsd, "USD")}，按目标配比补低配。`)}
            ${checkItem(`${weekKey}:ledger`, "补全本周台账", "人民币入金、U 数、生活出金、美股买入都已经记完。")}
          </div>
        </div>

        <details class="collapse-panel">
          <summary>本月复盘</summary>
          <div class="section-title">
            <div><h3>本月复盘</h3><p>避免只买了但没有检查方向。</p></div>
          </div>
          <div class="checklist">
            ${checkItem(`${monthKey}:stock-ratio`, "检查美股配比", "TSLA 30%、NVDA 30%、CRCL 40%，偏离时下次买入优先补低配。")}
            ${checkItem(`${monthKey}:raise`, "检查年度提额", "每过一年提高投入金额；到了周年就更新计划投入。")}
          </div>
        </details>

        <details class="collapse-panel">
          <summary>数据保护</summary>
          <div class="section-title">
            <div><h3>数据保护</h3><p>升级 App 不会清空记录；改动前也会自动留本机快照。</p></div>
          </div>
          <div class="button-row">
            <button class="ghost-button" type="button" id="export-data">导出备份</button>
            <button class="ghost-button" type="button" id="import-data">导入备份</button>
          </div>
          <div class="button-row">
            <button class="ghost-button" type="button" id="restore-backup">恢复最近快照</button>
            <button class="ghost-button" type="button" id="reset-plan">恢复默认计划</button>
          </div>
          <div class="button-row">
            <button class="ghost-button" type="button" id="set-lock">设置本机密码</button>
            <button class="ghost-button" type="button" id="clear-lock">关闭本机密码</button>
          </div>
          <input id="import-file" type="file" accept="application/json,.json" hidden />
          <button class="danger-button" type="button" id="reset-data">清空本机数据</button>
          <p class="hint">建议每次大改计划前先导出备份。公网 App 只提供空壳，真实记录保存在当前手机浏览器本地。</p>
        </details>
      </section>
    `;
  }

  function recordPanel(title, records) {
    return `
      <div class="panel">
        <div class="section-title">
          <div><h3>${title}</h3><p>${records.length ? `共 ${records.length} 笔` : "还没有记录"}</p></div>
        </div>
        <div class="record-list">
          ${records.length ? records.map(recordCard).join("") : `<p class="empty">先保存第一笔记录，后面这里会自动形成流水。</p>`}
        </div>
      </div>
    `;
  }

  function sortedRecords(market) {
    return state.records
      .filter((record) => record.market === market)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function recordCard(record) {
    const labelMap = {
      deposit: "入金",
      withdraw: "出金 / 生活支出",
      buy: "买入",
      sell: "卖出",
    };
    const amount =
      record.market === "stocks"
        ? money(record.amountUsd, "USD")
        : `${money(record.amountU, "USDT")} · ${money(record.amountCny || usdtToCny(record.amountU, record.rateCnyPerUsdt), "CNY", 0)}`;
    const sign = record.type === "withdraw" || record.type === "sell" ? "-" : "+";
    return `
      <article class="record-card">
        <div>
          <h4>${labelMap[record.type] || record.type}</h4>
          <p>${record.date} · ${escapeHtml(record.asset || "未备注")}</p>
          <button class="delete-button" type="button" data-edit="${record.id}">编辑</button>
          <button class="delete-button" type="button" data-delete="${record.id}">删除</button>
        </div>
        <div class="amount ${record.type}">${sign}${amount}</div>
      </article>
    `;
  }

  function editRecordModal() {
    if (!editingRecordId) return "";
    const record = state.records.find((item) => item.id === editingRecordId);
    if (!record) return "";
    const isStock = record.market === "stocks";
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <form id="edit-record-form" class="modal-card">
          <div class="section-title">
            <div>
              <h3>编辑记录</h3>
              <p>改错金额、日期或备注，不影响其他流水。</p>
            </div>
          </div>
          <input type="hidden" name="id" value="${escapeHtml(record.id)}" />
          <div class="two-col">
            <div class="field">
              <label for="edit-market">板块</label>
              <select id="edit-market" name="market">
                <option value="crypto" ${record.market === "crypto" ? "selected" : ""}>币圈</option>
                <option value="stocks" ${record.market === "stocks" ? "selected" : ""}>美股</option>
              </select>
            </div>
            <div class="field">
              <label for="edit-date">日期</label>
              <input id="edit-date" name="date" type="date" value="${record.date || todayISO()}" />
            </div>
          </div>
          <div class="two-col">
            <div class="field">
              <label for="edit-type">类型</label>
              <select id="edit-type" name="type">
                <option value="deposit" ${record.type === "deposit" ? "selected" : ""}>入金换 U</option>
                <option value="buy" ${record.type === "buy" ? "selected" : ""}>买入</option>
                <option value="withdraw" ${record.type === "withdraw" ? "selected" : ""}>卖 U 出金</option>
                <option value="sell" ${record.type === "sell" ? "selected" : ""}>美股卖出</option>
              </select>
            </div>
            <div class="field">
              <label for="edit-asset">资产 / 备注</label>
              <input id="edit-asset" name="asset" type="text" value="${escapeHtml(record.asset || "")}" />
            </div>
          </div>
          <div class="two-col">
            <div class="field">
              <label for="edit-usdt">USDT / USD</label>
              <input id="edit-usdt" name="amountMain" type="number" min="0" step="0.0001" value="${isStock ? Number(record.amountUsd || 0) : Number(record.amountU || 0)}" />
            </div>
            <div class="field">
              <label for="edit-cny">折合人民币</label>
              <input id="edit-cny" name="amountCny" type="number" min="0" step="0.01" value="${isStock ? (Number(record.amountUsd || 0) * state.rate.cnyPerUsdt).toFixed(2) : Number(record.amountCny || usdtToCny(record.amountU, record.rateCnyPerUsdt)).toFixed(2)}" />
            </div>
          </div>
          <div class="button-row">
            <button class="ghost-button" type="button" id="cancel-edit">取消</button>
            <button class="primary-button" type="submit">保存修改</button>
          </div>
        </form>
      </div>
    `;
  }

  function stockAssetRows() {
    const buys = buyTotalsByAsset("stocks");
    const total = [...buys.values()].reduce((sum, value) => sum + value, 0);
    return activePlan().stockTargets
      .map((asset) => {
        const current = buys.get(asset.symbol) || 0;
        const actual = total > 0 ? (current / total) * 100 : 0;
        return assetRow(asset.symbol, asset.target, actual, current, "USD");
      })
      .join("");
  }

  function stageLane() {
    const groups = [];
    activePlan().yearly.forEach((row) => {
      const last = groups[groups.length - 1];
      if (last && last.stage === row.stage) {
        last.end = row.year;
        last.finalAssetU = row.totalAssetU;
      } else {
        groups.push({
          stage: row.stage,
          start: row.year,
          end: row.year,
          finalAssetU: row.totalAssetU,
        });
      }
    });

    return groups
      .map(
        (group) => `
          <div class="stage-card ${stageClass(group.stage)}">
            <span>${group.stage}</span>
            <strong>第 ${group.start}-${group.end} 年</strong>
            <small>走到 ${money(group.finalAssetU / 10000, "万U", 2)}</small>
          </div>
        `,
      )
      .join("");
  }

  function planRows() {
    return activePlan().yearly
      .map((row) => {
        const active = row.year === currentPlanWeek().yearIndex + 1 ? " is-current" : "";
        return `
          <div class="plan-row ${stageClass(row.stage)}${active}">
            <div class="plan-row-head">
              <strong>第 ${row.year} 年</strong>
              <span>${escapeHtml(row.stage)}</span>
            </div>
            <div class="plan-row-target">
              <b>${money(row.weeklyU, "USDT", 0)}</b>
              <span>每周固定投 · 约 ${money(usdtToCny(row.weeklyU), "CNY", 0)}</span>
            </div>
            <div class="plan-row-metrics">
              <div><b>${money(row.fixedAnnualU / 10000, "万U", 2)}</b><span>年投水平</span></div>
              <div><b>${money(row.monthlyAvgU, "USDT", 0)}</b><span>月均投入</span></div>
              <div><b>${money(row.cumulativeU / 10000, "万U", 2)}</b><span>累计本金</span></div>
              <div><b>${money(row.totalAssetU / 10000, "万U", 2)}</b><span>年末总资产</span></div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function planEditorRows() {
    return activePlan().yearly
      .map(
        (row, index) => `
          <div class="edit-row">
            <div class="edit-row-title">
              <strong>第 ${row.year} 年</strong>
              <span>${escapeHtml(row.stage)}</span>
            </div>
            <div class="edit-grid">
              <label>每周U<input name="weeklyU-${index}" type="number" min="0" step="1" value="${row.weeklyU}" /></label>
              <label>年投U<input name="fixedAnnualU-${index}" type="number" min="0" step="1" value="${row.fixedAnnualU}" /></label>
              <label>月均U<input name="monthlyAvgU-${index}" type="number" min="0" step="1" value="${row.monthlyAvgU}" /></label>
              <label>累计U<input name="cumulativeU-${index}" type="number" min="0" step="1" value="${row.cumulativeU}" /></label>
              <label>目标U<input name="totalAssetU-${index}" type="number" min="0" step="1" value="${row.totalAssetU}" /></label>
              <label class="wide">阶段<input name="stage-${index}" type="text" value="${escapeHtml(row.stage)}" /></label>
            </div>
          </div>
        `,
      )
      .join("");
  }

  function stockTargetEditorRows() {
    return activePlan().stockTargets
      .map(
        (item, index) => `
          <div class="target-row">
            <label>标的<input name="stockSymbol-${index}" type="text" value="${escapeHtml(item.symbol)}" /></label>
            <label>比例<input name="stockTarget-${index}" type="number" min="0" step="1" value="${item.target}" /></label>
          </div>
        `,
      )
      .join("");
  }

  function stockTargetTotal() {
    return activePlan().stockTargets.reduce((total, item) => total + Number(item.target || 0), 0);
  }

  function assetRow(symbol, target, actual, amount, unit) {
    return `
      <div class="asset-row">
        <div class="asset-top">
          <strong>${symbol}</strong>
          <span class="pill">目标 ${target}%</span>
        </div>
        <div class="progress-bar"><span style="width:${Math.max(0, Math.min(100, actual))}%"></span></div>
        <div class="asset-meta"><span>已记录 ${money(amount, unit)}</span><span>当前 ${percent(actual)}</span></div>
      </div>
    `;
  }

  function checkItem(key, title, detail) {
    const checked = state.checks[key] ? "checked" : "";
    return `
      <label class="check-item">
        <input type="checkbox" data-check="${key}" ${checked} />
        <span><strong>${title}</strong><span>${detail}</span></span>
      </label>
    `;
  }

  function bindEvents() {
    document.querySelectorAll("[data-screen]").forEach((button) => {
      button.addEventListener("click", () => {
        activeScreen = button.dataset.screen;
        render();
      });
    });

    document.getElementById("refresh-rate")?.addEventListener("click", () => {
      showToast("正在刷新汇率");
      refreshRate();
    });

    const homeCnyInput = document.getElementById("home-cny");
    const homeUsdtInput = document.getElementById("home-usdt");
    homeCnyInput?.addEventListener("input", () => {
      homeUsdtInput.value = cnyToUsdt(Number(homeCnyInput.value)).toFixed(4);
    });
    homeUsdtInput?.addEventListener("input", () => {
      homeCnyInput.value = usdtToCny(Number(homeUsdtInput.value)).toFixed(2);
    });

    document.getElementById("home-deposit-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const amountCny = Number(form.get("amountCny"));
      const amountU = Number(form.get("amountU"));
      if (!amountCny || !amountU || amountCny <= 0 || amountU <= 0) {
        showToast("金额要大于 0");
        return;
      }
      state.records.push({
        id: uid(),
        market: "crypto",
        type: "deposit",
        date: todayISO(),
        amountCny,
        amountU,
        rateCnyPerUsdt: state.rate.cnyPerUsdt,
        asset: "USDT",
      });
      saveState();
      render();
      showToast("已记录换 U 入金");
    });

    const cryptoCnyInput = document.getElementById("crypto-cny");
    const cryptoUsdtInput = document.getElementById("crypto-usdt");
    cryptoUsdtInput?.addEventListener("input", () => {
      cryptoCnyInput.value = usdtToCny(Number(cryptoUsdtInput.value)).toFixed(2);
    });
    cryptoCnyInput?.addEventListener("input", () => {
      cryptoUsdtInput.value = cnyToUsdt(Number(cryptoCnyInput.value)).toFixed(4);
    });

    document.getElementById("crypto-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const amountCny = Number(form.get("amountCny"));
      const amountU = Number(form.get("amountU"));
      if (!amountCny || !amountU || amountCny <= 0 || amountU <= 0) {
        showToast("金额要大于 0");
        return;
      }
      state.records.push({
        id: uid(),
        market: "crypto",
        type: String(form.get("type")),
        date: String(form.get("date") || todayISO()),
        amountCny,
        amountU,
        rateCnyPerUsdt: state.rate.cnyPerUsdt,
        asset: String(form.get("asset") || "USDT").trim(),
      });
      saveState();
      render();
      showToast("已保存币圈记录");
    });

    document.getElementById("stock-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const amountUsd = Number(form.get("amountUsd"));
      if (!amountUsd || amountUsd <= 0) {
        showToast("金额要大于 0");
        return;
      }
      state.records.push({
        id: uid(),
        market: "stocks",
        type: String(form.get("type")),
        date: String(form.get("date") || todayISO()),
        amountUsd,
        asset: String(form.get("asset") || "OTHER").trim(),
      });
      saveState();
      render();
      showToast("已保存美股记录");
    });

    document.getElementById("settings-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      state.settings.monthlyStockUsd = Number(form.get("monthlyStockUsd")) || 0;
      state.settings.cryptoSharePct = Number(form.get("cryptoSharePct")) || 0;
      state.settings.stockSharePct = Number(form.get("stockSharePct")) || 0;
      state.settings.transitionMonths = Number(form.get("transitionMonths")) || 0;
      state.settings.transitionMonthlyU = Number(form.get("transitionMonthlyU")) || 0;
      state.settings.startedAt = String(form.get("startedAt") || todayISO());
      saveState();
      render();
      showToast("计划已更新");
    });

    document.getElementById("plan-editor-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const plan = activePlan();
      plan.yearly = plan.yearly.map((row, index) => ({
        ...row,
        weeklyU: Number(form.get(`weeklyU-${index}`)) || 0,
        fixedAnnualU: Number(form.get(`fixedAnnualU-${index}`)) || 0,
        monthlyAvgU: Number(form.get(`monthlyAvgU-${index}`)) || 0,
        cumulativeU: Number(form.get(`cumulativeU-${index}`)) || 0,
        totalAssetU: Number(form.get(`totalAssetU-${index}`)) || 0,
        stage: String(form.get(`stage-${index}`) || row.stage).trim(),
      }));
      plan.targetU = plan.yearly[plan.yearly.length - 1]?.totalAssetU || plan.targetU;
      plan.targetLabel = `总资产目标 ${money(plan.targetU / 10000, "万 U", 2)}`;
      state.plan = plan;
      saveState();
      render();
      showToast("14 年计划已保存");
    });

    document.getElementById("stock-target-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const plan = activePlan();
      plan.stockTargets = plan.stockTargets
        .map((item, index) => ({
          symbol: String(form.get(`stockSymbol-${index}`) || item.symbol).trim().toUpperCase(),
          target: Number(form.get(`stockTarget-${index}`)) || 0,
        }))
        .filter((item) => item.symbol);
      state.plan = plan;
      saveState();
      render();
      showToast(`美股比例已保存，合计 ${stockTargetTotal()}%`);
    });

    document.querySelectorAll("[data-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        editingRecordId = button.dataset.edit;
        render();
      });
    });

    document.getElementById("cancel-edit")?.addEventListener("click", () => {
      editingRecordId = "";
      render();
    });

    const editMainInput = document.getElementById("edit-usdt");
    const editCnyInput = document.getElementById("edit-cny");
    editMainInput?.addEventListener("input", () => {
      editCnyInput.value = usdtToCny(Number(editMainInput.value)).toFixed(2);
    });
    editCnyInput?.addEventListener("input", () => {
      editMainInput.value = cnyToUsdt(Number(editCnyInput.value)).toFixed(4);
    });

    document.getElementById("edit-record-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const id = String(form.get("id"));
      const market = String(form.get("market"));
      const type = String(form.get("type"));
      const amountMain = Number(form.get("amountMain"));
      const amountCny = Number(form.get("amountCny"));
      if (!amountMain || amountMain <= 0) {
        showToast("金额要大于 0");
        return;
      }
      state.records = state.records.map((record) => {
        if (record.id !== id) return record;
        if (market === "stocks") {
          return {
            id,
            market,
            type: type === "sell" ? "sell" : "buy",
            date: String(form.get("date") || todayISO()),
            amountUsd: amountMain,
            asset: String(form.get("asset") || "OTHER").trim(),
            source: record.source,
          };
        }
        return {
          id,
          market: "crypto",
          type: type === "withdraw" ? "withdraw" : type === "deposit" ? "deposit" : "buy",
          date: String(form.get("date") || todayISO()),
          amountU: amountMain,
          amountCny: amountCny || usdtToCny(amountMain),
          rateCnyPerUsdt: state.rate.cnyPerUsdt,
          asset: String(form.get("asset") || "USDT").trim(),
          source: record.source,
        };
      });
      editingRecordId = "";
      saveState();
      render();
      showToast("记录已更新");
    });

    document.querySelectorAll("[data-delete]").forEach((button) => {
      button.addEventListener("click", () => {
        state.records = state.records.filter((record) => record.id !== button.dataset.delete);
        saveState();
        render();
        showToast("已删除记录");
      });
    });

    document.querySelectorAll("[data-check]").forEach((input) => {
      input.addEventListener("change", () => {
        state.checks[input.dataset.check] = input.checked;
        saveState();
        showToast(input.checked ? "已勾选" : "已取消");
      });
    });

    document.getElementById("export-data")?.addEventListener("click", exportData);
    document.getElementById("import-data")?.addEventListener("click", () => {
      document.getElementById("import-file")?.click();
    });
    document.getElementById("import-file")?.addEventListener("change", importData);
    document.getElementById("restore-backup")?.addEventListener("click", restoreLatestBackup);
    document.getElementById("reset-plan")?.addEventListener("click", resetPlanOnly);
    document.getElementById("set-lock")?.addEventListener("click", setLocalLock);
    document.getElementById("clear-lock")?.addEventListener("click", clearLocalLock);
    document.getElementById("reset-data")?.addEventListener("click", resetData);
  }

  function bindLockEvents() {
    document.getElementById("unlock-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const pin = String(form.get("pin") || "");
      if (hashPin(pin) !== lockState.pinHash) {
        showToast("密码不对");
        return;
      }
      lockState.unlocked = true;
      render();
    });
  }

  function setLocalLock() {
    const pin = window.prompt("设置 4-6 位本机密码。这个密码只保存在当前设备。");
    if (!pin) return;
    if (!/^[0-9]{4,6}$/.test(pin)) {
      showToast("请输入 4-6 位数字密码");
      return;
    }
    const again = window.prompt("再输入一次确认密码。");
    if (pin !== again) {
      showToast("两次密码不一致");
      return;
    }
    lockState = { enabled: true, unlocked: true, pinHash: hashPin(pin) };
    saveLockState();
    showToast("本机密码已开启");
  }

  function clearLocalLock() {
    if (lockState.enabled) {
      const pin = window.prompt("输入当前密码来关闭本机密码。");
      if (hashPin(String(pin || "")) !== lockState.pinHash) {
        showToast("密码不对");
        return;
      }
    }
    lockState = { enabled: false, unlocked: true, pinHash: "" };
    saveLockState();
    showToast("本机密码已关闭");
  }

  function exportData() {
    const payload = {
      app: "crypto-ledger",
      version: 3,
      exportedAt: new Date().toISOString(),
      state,
      plan: activePlan(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `investment-ledger-${todayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("已导出备份文件");
  }

  function importData(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const nextState = parsed.state || parsed;
        state = normalizeState(nextState);
        saveState();
        render();
        showToast("备份已导入");
      } catch (_error) {
        showToast("备份文件格式不对");
      } finally {
        input.value = "";
      }
    };
    reader.readAsText(file);
  }

  function resetData() {
    const ok = window.confirm("确定清空所有本机记录和复盘勾选吗？这个操作不能撤销。");
    if (!ok) return;
    state = freshDefaultState();
    saveState();
    render();
    showToast("本机数据已清空");
  }

  function restoreLatestBackup() {
    const backup = latestBackup();
    if (!backup) {
      showToast("还没有本机快照");
      return;
    }
    const ok = window.confirm("恢复最近一次本机快照吗？当前数据会先自动保留一个快照。");
    if (!ok) return;
    state = normalizeState(backup.state);
    saveState();
    render();
    showToast("已恢复最近快照");
  }

  function resetPlanOnly() {
    const ok = window.confirm("只恢复默认计划吗？历史入金、出金、买入记录不会删除。");
    if (!ok) return;
    state.plan = clonePlan(PLAN);
    saveState();
    render();
    showToast("已恢复默认计划，记录未改动");
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 1500);
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        showToast("离线缓存暂时不可用");
      });
    });
  }
})();
