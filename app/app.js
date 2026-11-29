// NestLedger — a household budget site. Plain JavaScript, no libraries, no
// network: every figure comes from data.js, and every change the household
// makes is kept in this browser's localStorage (Reset demo data restores the
// seed figures). Views are hash routes: #/ #/transactions #/budgets #/bills
// #/goals #/reports.
(function () {
  'use strict';

  var SEED = window.NESTLEDGER_SEED;
  var STORE_KEY = 'nestledger-v1';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

  var CATEGORY_COLORS = {
    'Housing': '#1f4d3a', 'Groceries': '#c2703d', 'Transport': '#4a7fa5',
    'Utilities': '#e0a458', 'Dining out': '#b65c5c', 'Entertainment': '#7d6ba8',
    'Health': '#4f9d69', 'Kids': '#d97b9f', 'Pets': '#8a6d4b',
    'Clothing': '#5b8c8a', 'Savings': '#2e7d6b', 'Misc': '#9a9a9a',
    'Income': '#2e7d6b'
  };

  // ---------- state ----------
  function freshState() {
    var paid = {};
    paid[SEED.household.month] = SEED.billsPaidNov.slice();
    return {
      month: SEED.household.month,
      transactions: JSON.parse(JSON.stringify(SEED.transactions)),
      budgets: JSON.parse(JSON.stringify(SEED.budgets)),
      bills: JSON.parse(JSON.stringify(SEED.bills)),
      billsPaid: paid,
      goals: JSON.parse(JSON.stringify(SEED.goals)),
      history: JSON.parse(JSON.stringify(SEED.monthlyHistory))
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return freshState();
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.transactions) || !Array.isArray(s.budgets)) return freshState();
      return s;
    } catch (e) {
      return freshState();
    }
  }

  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  var state = loadState();

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function money0(n) {
    return '$' + Math.round(Number(n)).toLocaleString('en-US');
  }
  function monthLabel(m) {
    var p = m.split('-');
    return MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }
  function txMonth(tx) { return tx.date.slice(0, 7); }
  function isIncome(tx) { return tx.type === 'income' || tx.category === 'Income'; }
  function monthTxs(m) {
    return state.transactions.filter(function (t) { return txMonth(t) === m; });
  }
  function incomeTotal(m) {
    return monthTxs(m).reduce(function (s, t) { return s + (isIncome(t) ? t.amount : 0); }, 0);
  }
  function spentTotal(m) {
    return monthTxs(m).reduce(function (s, t) { return s + (isIncome(t) ? 0 : t.amount); }, 0);
  }
  function spentByCategory(m) {
    var out = {};
    monthTxs(m).forEach(function (t) {
      if (isIncome(t)) return;
      out[t.category] = (out[t.category] || 0) + t.amount;
    });
    return out;
  }
  function budgetLimit(cat) {
    var b = state.budgets.find(function (x) { return x.category === cat; });
    return b ? b.limit : 0;
  }
  function clampMonth(m) {
    if (m < SEED.household.earliestMonth) return SEED.household.earliestMonth;
    if (m > SEED.household.month) return SEED.household.month;
    return m;
  }
  function shiftMonth(m, delta) {
    var y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)) - 1 + delta;
    y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12;
    return clampMonth(y + '-' + String(mo + 1).padStart(2, '0'));
  }
  function paidBills(m) {
    if (m < SEED.household.month) return state.bills.map(function (b) { return b.id; });
    return state.billsPaid[m] || [];
  }
  function isBillPaid(billId, m) { return paidBills(m).indexOf(billId) !== -1; }
  function categories() {
    var seen = {};
    state.budgets.forEach(function (b) { seen[b.category] = true; });
    return Object.keys(seen);
  }

  // ---------- shared bits ----------
  function monthNav() {
    var prev = shiftMonth(state.month, -1), next = shiftMonth(state.month, 1);
    return '<div class="month-nav">' +
      '<button class="btn btn-ghost" data-action="month" data-month="' + prev + '"' +
      (state.month <= SEED.household.earliestMonth ? ' disabled' : '') + '>&#8249; <span class="mn-name">' + monthLabel(prev) + '</span></button>' +
      '<strong class="month-now">' + monthLabel(state.month) + '</strong>' +
      '<button class="btn btn-ghost" data-action="month" data-month="' + next + '"' +
      (state.month >= SEED.household.month ? ' disabled' : '') + '"><span class="mn-name">' + monthLabel(next) + '</span> &#8250;</button>' +
      '</div>';
  }

  function donut(parts, size) {
    // parts: [{label, value, color}] — hand-rolled SVG donut, no library.
    var total = parts.reduce(function (s, p) { return s + p.value; }, 0);
    if (!total) return '<p class="muted">No spending recorded this month yet.</p>';
    var r = 80, cx = 100, cy = 100, circ = 2 * Math.PI * r, offset = 0;
    var circles = parts.map(function (p) {
      var frac = p.value / total;
      var dash = frac * circ;
      var s = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + p.color +
        '" stroke-width="34" stroke-dasharray="' + dash.toFixed(2) + ' ' + (circ - dash).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" />';
      offset += dash;
      return s;
    }).join('');
    return '<svg class="donut" viewBox="0 0 200 200" width="' + (size || 220) + '" height="' + (size || 220) +
      '" role="img" aria-label="Spending by category">' + circles +
      '<text x="100" y="96" text-anchor="middle" class="donut-total">' + money0(total) + '</text>' +
      '<text x="100" y="118" text-anchor="middle" class="donut-label">spent</text></svg>';
  }

  function legend(parts) {
    var total = parts.reduce(function (s, p) { return s + p.value; }, 0) || 1;
    return '<ul class="legend">' + parts.map(function (p) {
      return '<li><span class="swatch" style="background:' + p.color + '"></span>' +
        '<span class="legend-name">' + esc(p.label) + '</span>' +
        '<span class="legend-val">' + money(p.value) + ' · ' + Math.round(p.value / total * 100) + '%</span></li>';
    }).join('') + '</ul>';
  }

  function barRow(label, spent, limit) {
    var pct = limit > 0 ? Math.min(100, Math.round(spent / limit * 100)) : 0;
    var over = limit > 0 && spent > limit;
    var cls = over ? 'over' : (pct >= 80 ? 'warm' : 'ok');
    return '<div class="bar-row"><div class="bar-head"><span>' + esc(label) + '</span>' +
      '<span>' + money(spent) + ' of ' + money(limit) + (over ? ' — ' + money(spent - limit) + ' over' : '') + '</span></div>' +
      '<div class="bar"><div class="bar-fill ' + cls + '" style="width:' + pct + '%"></div></div>' +
      '<div class="bar-pct">' + pct + '% of budget' + (over ? ' — over budget' : '') + '</div></div>';
  }

  function txRow(t, withDelete) {
    var d = new Date(t.date + 'T12:00:00');
    var dateStr = MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
    return '<tr><td>' + dateStr + '</td><td>' + esc(t.description) + '</td>' +
      '<td><span class="chip" style="--chip:' + (CATEGORY_COLORS[t.category] || '#888') + '">' + esc(t.category) + '</span></td>' +
      '<td class="num ' + (isIncome(t) ? 'in' : 'out') + '">' + (isIncome(t) ? '+' : '−') + money(t.amount) + '</td>' +
      (withDelete ? '<td><button class="btn btn-small btn-danger" data-action="delete-tx" data-id="' + t.id + '">Delete</button></td>' : '') +
      '</tr>';
  }

  function txTable(list, withDelete) {
    if (!list.length) return '<p class="muted">No transactions match. Try clearing the search or picking another month.</p>';
    return '<table class="tx-table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th>' +
      (withDelete ? '<th></th>' : '') + '</tr></thead><tbody>' +
      list.map(function (t) { return txRow(t, withDelete); }).join('') + '</tbody></table>';
  }

  // ---------- views ----------
  function viewDashboard() {
    var m = state.month;
    var income = incomeTotal(m), spent = spentTotal(m);
    var saved = state.history.find(function (h) { return h.month === m; });
    var savedAmt = saved ? saved.saved : 0;
    var left = income - spent;
    var rate = income > 0 ? Math.round(savedAmt / income * 100) : 0;
    var byCat = spentByCategory(m);
    var parts = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; })
      .map(function (c) { return { label: c, value: byCat[c], color: CATEGORY_COLORS[c] || '#888' }; });
    var recent = monthTxs(m).slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 6);
    var unpaid = state.bills.filter(function (b) { return !isBillPaid(b.id, m); })
      .sort(function (a, b) { return a.dueDay - b.dueDay; });
    var goal = state.goals[0];
    var goalPct = Math.round(goal.saved / goal.target * 100);
    var topBudgets = state.budgets.map(function (b) {
      return { name: b.category, spent: byCat[b.category] || 0, limit: b.limit };
    }).sort(function (a, b) { return (b.spent / b.limit) - (a.spent / a.limit); }).slice(0, 4);

    return '<h1>Good evening, Marlows</h1>' +
      '<p class="lede">Here is where the household stands in ' + monthLabel(m) + ' — money in, money out, and what is left for the rest of the month.</p>' +
      monthNav() +
      '<section class="cards">' +
      '<div class="card stat"><span class="stat-label">Income</span><strong>' + money(income) + '</strong><span class="muted">3 sources, all in</span></div>' +
      '<div class="card stat"><span class="stat-label">Spent</span><strong>' + money(spent) + '</strong><span class="muted">' + monthTxs(m).filter(function (t) { return !isIncome(t); }).length + ' purchases &amp; bills</span></div>' +
      '<div class="card stat"><span class="stat-label">Left to spend</span><strong>' + money(left) + '</strong><span class="muted">' + (income > 0 ? Math.round(left / income * 100) : 0) + '% of income untouched</span></div>' +
      '<div class="card stat"><span class="stat-label">Saved this month</span><strong>' + money(savedAmt) + '</strong><span class="muted">' + rate + '% savings rate</span></div>' +
      '</section>' +
      '<div class="grid-2">' +
      '<section class="card"><h2>Where ' + monthLabel(m) + '’s money went</h2><div class="donut-wrap">' + donut(parts) + legend(parts) + '</div></section>' +
      '<section class="card"><h2>Budgets to watch</h2>' + topBudgets.map(function (b) { return barRow(b.name, b.spent, b.limit); }).join('') +
      '<p><a class="btn" href="#/budgets">See all budgets</a></p></section>' +
      '</div>' +
      '<div class="grid-2">' +
      '<section class="card"><h2>Bills still to pay</h2>' +
      (unpaid.length ? '<ul class="bill-list">' + unpaid.map(function (b) {
        return '<li><span><strong>' + esc(b.name) + '</strong><br><span class="muted">Due ' + monthLabel(m).split(' ')[0] + ' ' + b.dueDay + ' · ' + money(b.amount) + '</span></span>' +
          '<button class="btn btn-small" data-action="pay-bill" data-id="' + b.id + '">Mark paid</button></li>';
      }).join('') + '</ul>' : '<p class="muted">Every bill for ' + monthLabel(m) + ' is paid. Nicely done.</p>') +
      '<p><a class="btn" href="#/bills">All bills</a></p></section>' +
      '<section class="card"><h2>' + esc(goal.name) + '</h2>' +
      '<p class="big-number">' + money(goal.saved) + ' <span class="muted">of ' + money(goal.target) + '</span></p>' +
      '<div class="bar"><div class="bar-fill ok" style="width:' + goalPct + '%"></div></div>' +
      '<p>' + goalPct + '% there — ' + money(goal.target - goal.saved) + ' to go. ' + esc(goal.note) + '</p>' +
      '<p><a class="btn" href="#/goals">All savings goals</a></p></section>' +
      '</div>' +
      '<section class="card"><h2>Recent transactions</h2>' + txTable(recent, false) +
      '<p><a class="btn" href="#/transactions">All transactions</a></p></section>';
  }

  function viewTransactions() {
    var m = state.month;
    var q = (state.filterQ || '').toLowerCase();
    var cat = state.filterCat || '';
    var typ = state.filterType || 'all';
    var list = monthTxs(m).slice().sort(function (a, b) { return b.date.localeCompare(a.date) || b.id.localeCompare(a.id); });
    if (q) list = list.filter(function (t) { return t.description.toLowerCase().indexOf(q) !== -1; });
    if (cat) list = list.filter(function (t) { return t.category === cat; });
    if (typ === 'expense') list = list.filter(function (t) { return !isIncome(t); });
    if (typ === 'income') list = list.filter(function (t) { return isIncome(t); });
    var totalOut = list.reduce(function (s, t) { return s + (isIncome(t) ? 0 : t.amount); }, 0);
    var totalIn = list.reduce(function (s, t) { return s + (isIncome(t) ? t.amount : 0); }, 0);
    var cats = [''].concat(categories()).concat(['Income']);
    return '<h1>Transactions</h1>' +
      '<p class="lede">Every dollar in and out of the household, for ' + monthLabel(m) + '. Add one below and it is saved in this browser straight away.</p>' +
      monthNav() +
      '<section class="card"><h2>Add a transaction</h2>' +
      '<form id="add-tx-form" class="form-grid">' +
      '<label>Date<input type="date" id="tx-date" value="' + m + '-28" required></label>' +
      '<label>Description<input type="text" id="tx-desc" placeholder="e.g. GreenMart — weekly groceries" maxlength="80" required></label>' +
      '<label>Category<select id="tx-cat">' + categories().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '<option>Income</option></select></label>' +
      '<label>Amount (USD)<input type="number" id="tx-amount" min="0.01" step="0.01" placeholder="0.00" required></label>' +
      '<label>Type<select id="tx-type"><option value="expense">Money out</option><option value="income">Money in</option></select></label>' +
      '<div class="form-actions"><button class="btn btn-primary" type="submit">Add transaction</button></div>' +
      '<p class="form-note" id="tx-msg" role="status"></p>' +
      '</form></section>' +
      '<section class="card"><h2>Find a transaction</h2>' +
      '<div class="filters"><input type="search" id="filter-q" placeholder="Search descriptions…" value="' + esc(state.filterQ || '') + '">' +
      '<select id="filter-cat">' + cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (c === cat ? ' selected' : '') + '>' + (c ? esc(c) : 'All categories') + '</option>';
      }).join('') + '</select>' +
      '<select id="filter-type"><option value="all"' + (typ === 'all' ? ' selected' : '') + '>All</option>' +
      '<option value="expense"' + (typ === 'expense' ? ' selected' : '') + '>Money out</option>' +
      '<option value="income"' + (typ === 'income' ? ' selected' : '') + '>Money in</option></select>' +
      '<button class="btn" id="export-csv" type="button">Download CSV</button></div>' +
      '<p class="muted">' + list.length + ' shown · ' + money(totalIn) + ' in · ' + money(totalOut) + ' out</p>' +
      txTable(list, true) + '</section>';
  }

  function viewBudgets() {
    var m = state.month;
    var byCat = spentByCategory(m);
    var totalLimit = state.budgets.reduce(function (s, b) { return s + b.limit; }, 0);
    var totalSpent = state.budgets.reduce(function (s, b) { return s + (byCat[b.category] || 0); }, 0);
    return '<h1>Budgets</h1>' +
      '<p class="lede">The plan for ' + monthLabel(m) + ': ' + money(totalLimit) + ' planned across ' + state.budgets.length +
      ' categories, ' + money(totalSpent) + ' spent so far. Change any limit and it sticks.</p>' +
      monthNav() +
      '<section class="card"><h2>' + monthLabel(m) + ' plan</h2>' +
      barRow('All categories', totalSpent, totalLimit) +
      state.budgets.map(function (b) {
        var spent = byCat[b.category] || 0;
        return '<div class="budget-row">' + barRow(b.category, spent, b.limit) +
          '<form class="budget-edit" data-category="' + esc(b.category) + '">' +
          '<label>Monthly limit $<input type="number" name="limit" min="0" step="1" value="' + b.limit + '" required></label>' +
          '<button class="btn btn-small" type="submit">Save limit</button></form></div>';
      }).join('') + '</section>' +
      '<section class="card"><h2>How the plan works</h2>' +
      '<p>The household sets one limit per category at the start of the month. Groceries and dining out are the two the Marlows watch most — groceries run about $145 a week, and takeaway is capped so a busy week does not eat the holiday fund. Savings is treated like a bill: ' + money(budgetLimit('Savings')) + ' leaves the current account on the 28th, before anything else is spent.</p></section>';
  }

  function viewBills() {
    var m = state.month;
    var paid = paidBills(m);
    var dueTotal = state.bills.filter(function (b) { return !isBillPaid(b.id, m); })
      .reduce(function (s, b) { return s + b.amount; }, 0);
    var sorted = state.bills.slice().sort(function (a, b) { return a.dueDay - b.dueDay; });
    return '<h1>Bills</h1>' +
      '<p class="lede">Recurring bills for ' + monthLabel(m) + ': ' + paid.length + ' of ' + state.bills.length +
      ' paid, ' + money(dueTotal) + ' still due. Marking a bill paid updates the dashboard too.</p>' +
      monthNav() +
      '<section class="card"><h2>This month’s bills</h2><ul class="bill-list big">' +
      sorted.map(function (b) {
        var isPaid = isBillPaid(b.id, m);
        return '<li class="' + (isPaid ? 'paid' : 'due') + '"><span><strong>' + esc(b.name) + '</strong><br>' +
          '<span class="muted">Due ' + monthLabel(m).split(' ')[0] + ' ' + b.dueDay + ' · ' + money(b.amount) + ' · ' +
          (b.autopay ? 'Autopay on' : 'Pay manually') + ' — ' + esc(b.note) + '</span></span>' +
          '<span class="bill-side"><span class="pill ' + (isPaid ? 'pill-paid' : 'pill-due') + '">' + (isPaid ? 'Paid' : 'Due') + '</span>' +
          '<button class="btn btn-small" data-action="toggle-bill" data-id="' + b.id + '">' + (isPaid ? 'Mark unpaid' : 'Mark paid') + '</button></span></li>';
      }).join('') + '</ul></section>' +
      '<section class="card"><h2>Add a recurring bill</h2>' +
      '<form id="add-bill-form" class="form-grid">' +
      '<label>Bill name<input type="text" id="bill-name" placeholder="e.g. Water filter subscription" maxlength="80" required></label>' +
      '<label>Amount (USD)<input type="number" id="bill-amount" min="0.01" step="0.01" placeholder="0.00" required></label>' +
      '<label>Due day of month<input type="number" id="bill-day" min="1" max="28" value="15" required></label>' +
      '<label class="check"><input type="checkbox" id="bill-autopay"> Autopay</label>' +
      '<div class="form-actions"><button class="btn btn-primary" type="submit">Add bill</button></div>' +
      '<p class="form-note" id="bill-msg" role="status"></p>' +
      '</form></section>';
  }

  function viewGoals() {
    var totalSaved = state.goals.reduce(function (s, g) { return s + g.saved; }, 0);
    var totalTarget = state.goals.reduce(function (s, g) { return s + g.target; }, 0);
    return '<h1>Savings goals</h1>' +
      '<p class="lede">' + money(totalSaved) + ' saved towards ' + money(totalTarget) +
      ' of goals. Add money to any goal — it moves the bar immediately and is kept in this browser.</p>' +
      '<section class="goals">' +
      state.goals.map(function (g) {
        var pct = Math.min(100, Math.round(g.saved / g.target * 100));
        return '<article class="card goal"><h2>' + esc(g.name) + '</h2>' +
          '<p class="big-number">' + money(g.saved) + ' <span class="muted">of ' + money(g.target) + '</span></p>' +
          '<div class="bar"><div class="bar-fill ok" style="width:' + pct + '%"></div></div>' +
          '<p>' + pct + '% there — ' + money(g.target - g.saved) + ' to go.</p>' +
          '<p class="muted">' + esc(g.note) + '</p>' +
          '<form class="goal-add" data-goal="' + g.id + '"><label>Add $<input type="number" name="amount" min="1" step="1" placeholder="50" required></label>' +
          '<button class="btn btn-small" type="submit">Add to goal</button></form></article>';
      }).join('') + '</section>' +
      '<section class="card"><h2>Start a new goal</h2>' +
      '<form id="add-goal-form" class="form-grid">' +
      '<label>Goal name<input type="text" id="goal-name" placeholder="e.g. New washing machine" maxlength="60" required></label>' +
      '<label>Target (USD)<input type="number" id="goal-target" min="1" step="1" placeholder="1000" required></label>' +
      '<label>Already saved (USD)<input type="number" id="goal-saved" min="0" step="1" value="0" required></label>' +
      '<div class="form-actions"><button class="btn btn-primary" type="submit">Add goal</button></div>' +
      '<p class="form-note" id="goal-msg" role="status"></p>' +
      '</form></section>';
  }

  function viewReports() {
    var m = state.month;
    var byCat = spentByCategory(m);
    var history = state.history.map(function (h) {
      if (h.month === m) return { month: h.month, income: incomeTotal(m), spent: spentTotal(m), saved: h.saved };
      return h;
    });
    var maxVal = Math.max.apply(null, history.map(function (h) { return Math.max(h.income, h.spent); }));
    var rows = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
    var total = spentTotal(m);
    var top = rows[0];
    var over = state.budgets.filter(function (b) { return (byCat[b.category] || 0) > b.limit; });
    var prevM = shiftMonth(m, -1);
    var prevSpent = prevM === m ? null : spentTotal(prevM);
    var dining = byCat['Dining out'] || 0;
    var insights = [];
    if (top) insights.push('<strong>' + esc(top) + '</strong> is the biggest cost this month at ' + money(byCat[top]) + ' — ' + Math.round(byCat[top] / (total || 1) * 100) + '% of all spending.');
    if (over.length) insights.push('Over budget: ' + over.map(function (b) { return esc(b.category) + ' (' + money((byCat[b.category] || 0) - b.limit) + ' over)'; }).join(', ') + '.');
    else insights.push('Every category is inside its budget this month — the first time since August.');
    if (prevSpent != null) {
      var diff = total - prevSpent;
      insights.push('Spending is ' + money(Math.abs(diff)) + (diff >= 0 ? ' higher' : ' lower') + ' than ' + monthLabel(prevM) + ' (' + money(prevSpent) + ').');
    }
    var saved = history.find(function (h) { return h.month === m; });
    if (saved) insights.push('Savings rate is ' + Math.round(saved.saved / (incomeTotal(m) || 1) * 100) + '% — the household target is 12%.');
    insights.push('Dining out is ' + money(dining) + ' against a ' + money(budgetLimit('Dining out')) + ' budget; cooking the two takeaway nights at home would free about $45 a month.');

    return '<h1>Reports</h1>' +
      '<p class="lede">Six months at a glance, and what ' + monthLabel(m) + ' actually says about the household’s habits.</p>' +
      monthNav() +
      '<section class="card"><h2>Income vs spending — last 6 months</h2>' +
      '<div class="chart6">' + history.map(function (h) {
        var ih = Math.round(h.income / maxVal * 100), sh = Math.round(h.spent / maxVal * 100);
        return '<div class="chart6-col"><div class="chart6-bars">' +
          '<div class="chart6-bar in" style="height:' + ih + '%" title="Income ' + money(h.income) + '"></div>' +
          '<div class="chart6-bar out" style="height:' + sh + '%" title="Spent ' + money(h.spent) + '"></div></div>' +
          '<span class="chart6-label">' + h.month.slice(5) + '/' + h.month.slice(2, 4) + '</span></div>';
      }).join('') + '</div>' +
      '<p class="chart6-key"><span class="key-in">Income</span><span class="key-out">Spent</span> · ' +
      monthLabel(m) + ' so far: ' + money(incomeTotal(m)) + ' in, ' + money(total) + ' out.</p></section>' +
      '<div class="grid-2"><section class="card"><h2>Where the money went — ' + monthLabel(m) + '</h2>' +
      '<table class="tx-table"><thead><tr><th>Category</th><th class="num">Spent</th><th class="num">Share</th><th class="num">Budget</th></tr></thead><tbody>' +
      rows.map(function (c) {
        return '<tr><td><span class="swatch" style="background:' + (CATEGORY_COLORS[c] || '#888') + '"></span> ' + esc(c) + '</td>' +
          '<td class="num">' + money(byCat[c]) + '</td><td class="num">' + Math.round(byCat[c] / (total || 1) * 100) + '%</td>' +
          '<td class="num">' + money(budgetLimit(c)) + '</td></tr>';
      }).join('') + '</tbody></table></section>' +
      '<section class="card"><h2>What this month says</h2><ul class="insights">' +
      insights.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>' +
      '<p><button class="btn" id="export-csv-2" type="button">Download ' + monthLabel(m) + ' as CSV</button></p></section></div>';
  }

  // ---------- actions ----------
  function exportCSV() {
    var m = state.month;
    var rows = [['Date', 'Description', 'Category', 'Type', 'Amount (USD)']];
    monthTxs(m).slice().sort(function (a, b) { return a.date.localeCompare(b.date); }).forEach(function (t) {
      rows.push([t.date, '"' + t.description.replace(/"/g, '""') + '"', t.category, isIncome(t) ? 'income' : 'expense', t.amount.toFixed(2)]);
    });
    var blob = new Blob([rows.map(function (r) { return r.join(','); }).join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'nestledger-' + m + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function bindCommon() {
    document.querySelectorAll('[data-action="month"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.month = clampMonth(btn.getAttribute('data-month'));
        saveState(); render();
      });
    });
    document.querySelectorAll('[data-action="delete-tx"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.transactions = state.transactions.filter(function (t) { return t.id !== btn.getAttribute('data-id'); });
        saveState(); render();
      });
    });
    document.querySelectorAll('[data-action="pay-bill"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleBill(btn.getAttribute('data-id'), true);
      });
    });
    document.querySelectorAll('[data-action="toggle-bill"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        toggleBill(id, !isBillPaid(id, state.month));
      });
    });
    var ex = $('export-csv'); if (ex) ex.addEventListener('click', exportCSV);
    var ex2 = $('export-csv-2'); if (ex2) ex2.addEventListener('click', exportCSV);
  }

  function toggleBill(id, paid) {
    var m = state.month;
    if (!state.billsPaid[m]) state.billsPaid[m] = [];
    var list = state.billsPaid[m];
    var i = list.indexOf(id);
    if (paid && i === -1) list.push(id);
    if (!paid && i !== -1) list.splice(i, 1);
    saveState(); render();
  }

  function bindForms() {
    var f = $('add-tx-form');
    if (f) f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var amount = Number($('tx-amount').value);
      var desc = $('tx-desc').value.trim();
      var date = $('tx-date').value;
      var msg = $('tx-msg');
      if (!desc || !date || !(amount > 0)) { msg.textContent = 'Please fill in a date, a description and an amount above $0.'; return; }
      var type = $('tx-type').value;
      var cat = type === 'income' ? 'Income' : $('tx-cat').value;
      state.transactions.push({
        id: 't-u' + Date.now(), date: date, description: desc,
        category: cat, amount: Math.round(amount * 100) / 100,
        type: type === 'income' ? 'income' : undefined
      });
      saveState(); render();
      var m2 = $('tx-msg'); if (m2) m2.textContent = 'Added — ' + desc + ' (' + money(amount) + ').';
    });
    var fq = $('filter-q');
    if (fq) fq.addEventListener('input', function () { state.filterQ = fq.value; saveState(); renderKeepFocus('filter-q', fq.selectionStart); });
    var fc = $('filter-cat');
    if (fc) fc.addEventListener('change', function () { state.filterCat = fc.value; saveState(); render(); });
    var ft = $('filter-type');
    if (ft) ft.addEventListener('change', function () { state.filterType = ft.value; saveState(); render(); });

    document.querySelectorAll('.budget-edit').forEach(function (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var cat = form.getAttribute('data-category');
        var val = Number(form.limit.value);
        if (!(val >= 0)) return;
        var b = state.budgets.find(function (x) { return x.category === cat; });
        if (b) { b.limit = Math.round(val); saveState(); render(); }
      });
    });

    var bf = $('add-bill-form');
    if (bf) bf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var amount = Number($('bill-amount').value);
      var name = $('bill-name').value.trim();
      var day = Number($('bill-day').value);
      if (!name || !(amount > 0) || !(day >= 1 && day <= 28)) { $('bill-msg').textContent = 'Please give the bill a name, an amount above $0 and a due day from 1 to 28.'; return; }
      state.bills.push({ id: 'bill-u' + Date.now(), name: name, amount: Math.round(amount * 100) / 100, dueDay: day, autopay: $('bill-autopay').checked, note: 'Added by the household' });
      saveState(); render();
      var m2 = $('bill-msg'); if (m2) m2.textContent = 'Added — ' + name + ' (' + money(amount) + ', due day ' + day + ').';
    });

    document.querySelectorAll('.goal-add').forEach(function (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var amt = Number(form.amount.value);
        if (!(amt > 0)) return;
        var g = state.goals.find(function (x) { return x.id === form.getAttribute('data-goal'); });
        if (g) { g.saved = Math.round((g.saved + amt) * 100) / 100; saveState(); render(); }
      });
    });

    var gf = $('add-goal-form');
    if (gf) gf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = $('goal-name').value.trim();
      var target = Number($('goal-target').value);
      var saved = Number($('goal-saved').value);
      if (!name || !(target > 0) || !(saved >= 0)) { $('goal-msg').textContent = 'Please give the goal a name and a target above $0.'; return; }
      state.goals.push({ id: 'goal-u' + Date.now(), name: name, target: Math.round(target), saved: Math.round(saved), note: 'Added by the household' });
      saveState(); render();
      var m2 = $('goal-msg'); if (m2) m2.textContent = 'Added — ' + name + ' (' + money(target) + ' target).';
    });
  }

  function renderKeepFocus(id, pos) {
    render();
    var el = $(id);
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* not a text input */ } }
  }

  // ---------- router ----------
  var ROUTES = {
    '/': viewDashboard,
    '/transactions': viewTransactions,
    '/budgets': viewBudgets,
    '/bills': viewBills,
    '/goals': viewGoals,
    '/reports': viewReports
  };

  function render() {
    var hash = (location.hash || '#/').replace(/^#/, '');
    var view = ROUTES[hash] || viewDashboard;
    document.querySelectorAll('.nav a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('href') === '#' + (ROUTES[hash] ? hash : '/'));
    });
    $('view').innerHTML = view();
    bindCommon();
    bindForms();
    window.scrollTo(0, 0);
  }

  // ---------- boot ----------
  window.NL = {
    resetDemo: function () {
      if (!window.confirm('Reset all demo data? Your edits in this browser will be replaced with the original Marlow household figures.')) return;
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      state = freshState();
      saveState(); render();
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    $('reset-demo').addEventListener('click', window.NL.resetDemo);
    $('year').textContent = '2026';
    window.addEventListener('hashchange', render);
    render();
  });
})();
