// --------- Game Config ----------
const CONFIG = {
  maxDays: 30,
  startingCash: 2000,
  startingDebt: 1500,
  dailyInterestRate: 0.03, // 3% daily for classic pressure
  capacityMax: 100,
  stashMax: 200,
  baseHealth: 100,
  locations: ["Downtown", "Uptown", "Harbor", "Subway", "Park"],
  drugs: [
    { id: "weed", name: "Weed", base: 200, vol: 0.40 },
    { id: "coke", name: "Cocaine", base: 1200, vol: 0.55 },
    { id: "heroin", name: "Heroin", base: 1000, vol: 0.60 },
    { id: "acid", name: "Acid", base: 350, vol: 0.50 },
    { id: "meth", name: "Meth", base: 800, vol: 0.50 },
    { id: "shrooms", name: "Shrooms", base: 250, vol: 0.45 }
  ],
  policeChancePerDay: 0.18,
  randomEventChancePerDay: 0.25,
  priceSpikeChance: 0.06,
  priceCrashChance: 0.06,
};

// --------- Game State ----------
const State = {
  day: 1,
  location: CONFIG.locations[0],
  cash: CONFIG.startingCash,
  debt: CONFIG.startingDebt,
  health: CONFIG.baseHealth,
  capacityUsed: 0,
  capacityMax: CONFIG.capacityMax,
  bank: 0,
  stashUsed: 0,
  stashMax: CONFIG.stashMax,
  inventory: Object.fromEntries(CONFIG.drugs.map(d => [d.id, 0])),
  stash: Object.fromEntries(CONFIG.drugs.map(d => [d.id, 0])),
  prices: Object.fromEntries(CONFIG.drugs.map(d => [d.id, d.base])),
  weapons: [], // simple placeholder
};

// --------- Utility ----------
const rand = (min, max) => Math.random() * (max - min) + min;
const chance = (p) => Math.random() < p;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const log = (msg, badge) => {
  const li = document.createElement("li");
  li.textContent = msg;
  if (badge) {
    const b = document.createElement("span");
    b.className = `badge ${badge}`;
    b.textContent = badge.replace("badge-", "").toUpperCase();
    li.appendChild(b);
  }
  document.getElementById("logList").prepend(li);
};

// --------- Market Update ----------
function updateMarket() {
  CONFIG.drugs.forEach(d => {
    const noise = rand(-d.vol, d.vol);
    let price = Math.round(d.base * (1 + noise));
    // Special events: spikes/crashes
    if (chance(CONFIG.priceSpikeChance)) {
      price = Math.round(price * rand(1.8, 2.5));
      log(`${d.name} price spike! Now $${price}`, "badge-info");
    } else if (chance(CONFIG.priceCrashChance)) {
      price = Math.round(price * rand(0.35, 0.6));
      log(`${d.name} price crash. Now $${price}`, "badge-danger");
    }
    State.prices[d.id] = clamp(price, 10, 99999);
  });
}

// --------- Capacity calc ----------
function recomputeCapacity() {
  State.capacityUsed = Object.values(State.inventory).reduce((a, b) => a + b, 0);
  State.stashUsed = Object.values(State.stash).reduce((a, b) => a + b, 0);
}

// --------- Transactions ----------
function buy(drugId, units) {
  units = Math.max(0, Math.floor(units));
  const price = State.prices[drugId];
  const cost = price * units;
  if (units <= 0) return;
  if (cost > State.cash) return log("Not enough cash to buy.", "badge-danger");
  if (State.capacityUsed + units > State.capacityMax) return log("Not enough capacity.", "badge-danger");
  State.cash -= cost;
  State.inventory[drugId] += units;
  recomputeCapacity();
  log(`Bought ${units} of ${drugId} at $${price} each (-$${cost}).`, "badge-success");
  render();
}

function sell(drugId, units) {
  units = Math.max(0, Math.floor(units));
  const price = State.prices[drugId];
  if (units <= 0) return;
  if (State.inventory[drugId] < units) return log("Not enough inventory to sell.", "badge-danger");
  const gain = price * units;
  State.inventory[drugId] -= units;
  State.cash += gain;
  recomputeCapacity();
  log(`Sold ${units} of ${drugId} at $${price} each (+$${gain}).`, "badge-success");
  render();
}

// --------- Travel & Day cycle ----------
function travel(newLocation) {
  if (newLocation === State.location) return;
  State.location = newLocation;
  log(`Traveled to ${newLocation}.`, "badge-info");
  advanceDay();
}

function advanceDay() {
  accrueDebt();
  State.day += 1;
  if (State.day > CONFIG.maxDays || State.health <= 0) {
    endGame();
    return;
  }
  updateMarket();
  triggerRandomEvent();
  policeEncounter();
  render();
}

// --------- Debt ----------
function accrueDebt() {
  const before = State.debt;
  State.debt = Math.round(State.debt * (1 + CONFIG.dailyInterestRate));
  const delta = State.debt - before;
  log(`Debt accrues by $${delta} (now $${State.debt}).`);
}

// --------- Random Events ----------
function triggerRandomEvent() {
  if (!chance(CONFIG.randomEventChancePerDay)) return;
  const events = ["price_spike", "price_crash", "free_drugs", "mugging", "weapon_offer"];
  const event = events[Math.floor(rand(0, events.length))];

  switch (event) {
    case "free_drugs": {
      const d = pickDrug();
      const units = Math.floor(rand(3, 15));
      State.inventory[d.id] += units;
      recomputeCapacity();
      log(`Found ${units} units of ${d.name}.`, "badge-success");
      break;
    }
    case "mugging": {
      const loss = Math.round(rand(50, 400));
      State.cash = Math.max(0, State.cash - loss);
      log(`Mugged! Lost $${loss}.`, "badge-danger");
      break;
    }
    case "weapon_offer": {
      const weapon = { name: "Knife", dmg: 6 };
      State.weapons.push(weapon);
      log(`Offered a ${weapon.name}. Damage ${weapon.dmg}.`, "badge-info");
      break;
    }
    case "price_spike": {
      const d = pickDrug();
      State.prices[d.id] = Math.round(State.prices[d.id] * rand(1.8, 2.4));
      log(`${d.name} sudden scarcity — prices surge!`, "badge-info");
      break;
    }
    case "price_crash": {
      const d = pickDrug();
      State.prices[d.id] = Math.round(State.prices[d.id] * rand(0.4, 0.6));
      log(`${d.name} flooded market — prices collapse.`, "badge-danger");
      break;
    }
  }
}

function pickDrug() {
  const i = Math.floor(rand(0, CONFIG.drugs.length));
  return CONFIG.drugs[i];
}

// --------- Police Encounter ----------
function policeEncounter() {
  if (!chance(CONFIG.policeChancePerDay)) return;
  log("Police encounter!", "badge-danger");
  const choice = resolvePoliceChoice(); // Auto-decide for MVP; you can add UI choices.

  if (choice === "flee") {
    const fleeSuccess = chance(0.55 - (State.capacityUsed / State.capacityMax) * 0.25);
    if (fleeSuccess) {
      log("You escaped the police.", "badge-success");
    } else {
      const dmg = Math.floor(rand(5, 16));
      State.health = Math.max(0, State.health - dmg);
      confiscateSomeDrugs();
      log(`Failed to flee. Lost health (${dmg}) and some inventory.`, "badge-danger");
    }
  } else if (choice === "fight") {
    const weaponBonus = State.weapons.length ? 0.15 : 0.0;
    const win = chance(0.35 + weaponBonus);
    if (win) {
      log("You fought off the police.", "badge-success");
    } else {
      const dmg = Math.floor(rand(10, 25));
      State.health = Math.max(0, State.health - dmg);
      confiscateSomeDrugs();
      log(`Defeated. Health -${dmg}, inventory confiscated.`, "badge-danger");
    }
  } else {
    const fine = Math.round(rand(100, 400));
    State.cash = Math.max(0, State.cash - fine);
    confiscateSomeDrugs();
    log(`You surrendered. Fined $${fine} and lost inventory.`, "badge-danger");
  }

  if (State.health <= 0) endGame();
}

function resolvePoliceChoice() {
  // For MVP, choose based on current risk; later replace with player dialog.
  if (State.capacityUsed / State.capacityMax > 0.7) return "flee";
  return "surrender";
}

function confiscateSomeDrugs() {
  // Remove 20–40% of each drug held
  CONFIG.drugs.forEach(d => {
    const held = State.inventory[d.id];
    if (held > 0) {
      const confiscated = Math.floor(held * rand(0.2, 0.4));
      State.inventory[d.id] = Math.max(0, held - confiscated);
    }
  });
  recomputeCapacity();
}

// --------- Stash & Bank ----------
function stashDeposit(drugId, units) {
  units = Math.max(0, Math.floor(units));
  if (State.inventory[drugId] < units) return log("Not enough inventory.", "badge-danger");
  if (State.stashUsed + units > State.stashMax) return log("Stash is full.", "badge-danger");
  State.inventory[drugId] -= units;
  State.stash[drugId] += units;
  recomputeCapacity();
  log(`Deposited ${units} ${drugId} to stash.`, "badge-info");
  render();
}

function stashWithdraw(drugId, units) {
  units = Math.max(0, Math.floor(units));
  if (State.stash[drugId] < units) return log("Not enough in stash.", "badge-danger");
  if (State.capacityUsed + units > State.capacityMax) return log("Not enough carry capacity.", "badge-danger");
  State.stash[drugId] -= units;
  State.inventory[drugId] += units;
  recomputeCapacity();
  log(`Withdrew ${units} ${drugId} from stash.`, "badge-info");
  render();
}

function bankDeposit(amount) {
  amount = Math.max(0, Math.floor(amount));
  if (amount > State.cash) return log("Not enough cash.", "badge-danger");
  State.cash -= amount;
  State.bank += amount;
  log(`Deposited $${amount} to bank.`, "badge-info");
  render();
}

function bankWithdraw(amount) {
  amount = Math.max(0, Math.floor(amount));
  if (amount > State.bank) return log("Not enough in bank.", "badge-danger");
  State.bank -= amount;
  State.cash += amount;
  log(`Withdrew $${amount} from bank.`, "badge-info");
  render();
}

// --------- End Game ----------
function endGame() {
  const stashValue = CONFIG.drugs.reduce((sum, d) => sum + State.stash[d.id] * d.base, 0);
  const score = State.cash + State.bank + stashValue - State.debt;
  log(`Game Over. Final score: ${score}.`, "badge-info");
  disableAll();
}

function disableAll() {
  document.querySelectorAll("button, input, select").forEach(el => {
    el.disabled = true;
  });
}

// --------- Rendering ----------
function render() {
  document.getElementById("day").textContent = State.day;
  document.getElementById("maxDays").textContent = CONFIG.maxDays;
  document.getElementById("location").textContent = State.location;
  document.getElementById("cash").textContent = State.cash;
  document.getElementById("debt").textContent = State.debt;
  document.getElementById("health").textContent = State.health;
  document.getElementById("capacityUsed").textContent = State.capacityUsed;
  document.getElementById("capacityMax").textContent = State.capacityMax;
  document.getElementById("stashUsed").textContent = State.stashUsed;
  document.getElementById("stashMax").textContent = State.stashMax;
  document.getElementById("bankBalance").textContent = State.bank;

  const destination = document.getElementById("destination");
  destination.innerHTML = "";
  CONFIG.locations.forEach(loc => {
    const opt = document.createElement("option");
    opt.value = loc;
    opt.textContent = loc;
    if (loc === State.location) opt.selected = true;
    destination.appendChild(opt);
  });

  // Market table
  const tbody = document.getElementById("marketBody");
  tbody.innerHTML = "";
  CONFIG.drugs.forEach(d => {
    const tr = document.createElement("tr");

    const owned = State.inventory[d.id];
    const price = State.prices[d.id];

    tr.innerHTML = `
      <td>${d.name}</td>
      <td>$${price}</td>
      <td>${owned}</td>
      <td>
        <input type="number" min="0" placeholder="Units" data-buy="${d.id}" />
        <button data-buy-btn="${d.id}">Buy</button>
      </td>
      <td>
        <input type="number" min="0" placeholder="Units" data-sell="${d.id}" />
        <button data-sell-btn="${d.id}">Sell</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // Stash drug selector
  const stashDrugSel = document.getElementById("stashDrug");
  stashDrugSel.innerHTML = "";
  CONFIG.drugs.forEach(d => {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = d.name;
    stashDrugSel.appendChild(opt);
  });

  // Bind buttons (re-bind after re-render)
  document.querySelectorAll("[data-buy-btn]").forEach(btn => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-buy-btn");
      const input = document.querySelector(`input[data-buy="${id}"]`);
      buy(id, Number(input.value));
      input.value = "";
    };
  });
  document.querySelectorAll("[data-sell-btn]").forEach(btn => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-sell-btn");
      const input = document.querySelector(`input[data-sell="${id}"]`);
      sell(id, Number(input.value));
      input.value = "";
    };
  });
}

// --------- Event bindings ----------
function bindUI() {
  document.getElementById("travelBtn").onclick = () => {
    const dest = document.getElementById("destination").value;
    travel(dest);
  };
  document.getElementById("stashDepositBtn").onclick = () => {
    const drug = document.getElementById("stashDrug").value;
    const units = Number(document.getElementById("stashUnits").value);
    stashDeposit(drug, units);
    document.getElementById("stashUnits").value = "";
  };
  document.getElementById("stashWithdrawBtn").onclick = () => {
    const drug = document.getElementById("stashDrug").value;
    const units = Number(document.getElementById("stashUnits").value);
    stashWithdraw(drug, units);
    document.getElementById("stashUnits").value = "";
  };
  document.getElementById("bankDepositBtn").onclick = () => {
    const amt = Number(document.getElementById("bankAmount").value);
    bankDeposit(amt);
    document.getElementById("bankAmount").value = "";
  };
  document.getElementById("bankWithdrawBtn").onclick = () => {
    const amt = Number(document.getElementById("bankAmount").value);
    bankWithdraw(amt);
    document.getElementById("bankAmount").value = "";
  };
  document.getElementById("endDayBtn").onclick = () => {
    log("You wait out the day.", "badge-info");
    advanceDay();
  };
  document.getElementById("newGameBtn").onclick = () => {
    window.location.reload();
  };
}

// --------- Boot ----------
function start() {
  document.getElementById("maxDays").textContent = CONFIG.maxDays;
  updateMarket();
  recomputeCapacity();
  bindUI();
  render();
  log("New game started.", "badge-info");
}

start();
