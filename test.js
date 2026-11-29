const P = require("./parser");
let failed = 0;
let passed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log("  ok  " + msg);
  } else {
    failed++;
    console.log("  FAIL  " + msg);
  }
}

function nearly(a, b, msg) {
  const ok = Math.abs(Number(a) - Number(b)) < 0.001;
  assert(ok, msg + " (got " + a + ", expected " + b + ")");
}

function centsEqual(a, b, msg) {
  assert(P.toCents(a) === P.toCents(b), msg + " (got " + P.formatMoney(a) + ", expected " + P.formatMoney(b) + ")");
}

console.log("Parser samples");

const sample1 = `
HOPPER & CO
Table 14    Guests 11
Server: Maya
--------------------------------
2 Tacos                18.00
Quesadilla             14.50
Cobb Salad             16.00
Margarita              13.00
House Burger           17.00
Fries                  6.00
Pitcher IPA            24.00
Churros                9.00
Iced Tea               3.50
--------------------------------
Subtotal              121.00
Tax                     9.92
Total                 130.92
Suggested Tip 20%      24.20
`;

const r1 = P.parseReceipt(sample1);
assert(r1.items.length === 9, "sample1 has 9 items, got " + r1.items.length);
assert(r1.items[0].name === "2 Tacos" && r1.items[0].price === 18 && r1.items[0].qty === 2, "qty prefix 2 Tacos 18.00 -> " + JSON.stringify(r1.items[0]));
nearly(r1.items.reduce((s, i) => s + i.price, 0), 121, "items sum to 121");
nearly(r1.tax, 9.92, "tax 9.92");
assert(r1.foundTax, "found tax");
assert(!r1.foundGrat, "suggested tip not treated as auto-grat");
nearly(r1.subtotal, 121, "subtotal 121");
nearly(r1.total, 130.92, "total 130.92");
assert(r1.items.every((i) => !/subtotal|tax|total|suggested/i.test(i.name)), "no summary lines in items");

const sample2 = `
THE CANTINA
1  Chicken Bowl        14.00
3  Elote               21.00
Guac                   3.50
2 x Draft              16.00
Auto Gratuity 18%      9.81
Sub Total              54.50
Sales Tax 8.6%         4.69
Amount Due             69.00
Visa XXXX 4242         69.00
Thank you for dining
`;

const r2 = P.parseReceipt(sample2);
assert(r2.items.length === 4, "sample2 has 4 items, got " + r2.items.length + " " + JSON.stringify(r2.items));
assert(r2.items[1].qty === 3 && r2.items[1].name === "3 Elote", "3 Elote qty");
assert(r2.items[3].qty === 2 && /Draft/.test(r2.items[3].name), "2 x Draft");
nearly(r2.gratuity, 9.81, "auto gratuity 9.81");
assert(r2.foundGrat, "found auto grat");
nearly(r2.tax, 4.69, "tax 4.69");
nearly(r2.subtotal, 54.50, "subtotal 54.50");
nearly(r2.total, 69, "amount due 69");
assert(!r2.items.some((i) => /visa|thank/i.test(i.name)), "payment/thanks ignored");

const sample3 = `
Burger                 12,50
2 Cokes                5,00
Tax                    1,40
Total                  18,90
`;
const r3 = P.parseReceipt(sample3);
nearly(r3.items[0].price, 12.5, "european decimal comma 12,50");
nearly(r3.items[1].price, 5, "5,00");
nearly(r3.tax, 1.4, "tax 1,40");

console.log("\nSplit math");

function people(n) {
  const arr = [];
  for (let i = 1; i <= n; i++) arr.push({ id: "p" + i, name: "P" + i });
  return arr;
}

// Shared split: $18 tacos on 2 people, 20% tip, $9.92 tax, other items on others
const itemsShared = [
  { name: "2 Tacos", price: 18, assignedTo: ["p1", "p2"] },
  { name: "Burger", price: 17, assignedTo: ["p3"] },
  { name: "Pitcher", price: 24, assignedTo: ["p1", "p2", "p3", "p4"] }
];
const s1 = P.computeSplit({
  items: itemsShared,
  people: people(4),
  tax: 4.81,
  tipPercent: 20
});
nearly(s1.subtotal, 59, "shared subtotal 59");
nearly(s1.tip, 11.8, "20% of 59 = 11.80");
nearly(s1.grand, 59 + 4.81 + 11.8, "grand = sub+tax+tip");
centsEqual(s1.people[0].itemTotal, 18 / 2 + 24 / 4, "P1 item share 9+6=15");
centsEqual(s1.people[1].itemTotal, 15, "P2 item share 15");
centsEqual(s1.people[2].itemTotal, 17 + 6, "P3 item share 23");
centsEqual(s1.people[3].itemTotal, 6, "P4 item share 6");

const peopleSum = s1.people.reduce((s, p) => s + P.toCents(p.total), 0) + P.toCents(s1.unassigned.total);
assert(peopleSum === P.toCents(s1.grand), "people+unassigned cents == grand cents (" + peopleSum + " vs " + P.toCents(s1.grand) + ")");

for (const p of s1.people) {
  centsEqual(p.itemTotal + p.taxShare + p.tipShare, p.total, p.name + " components sum to total");
}

// Unassigned leftover
const s2 = P.computeSplit({
  items: [
    { name: "A", price: 10, assignedTo: ["p1"] },
    { name: "B", price: 10, assignedTo: [] }
  ],
  people: people(2),
  tax: 2,
  tipPercent: 20
});
nearly(s2.subtotal, 20, "unassigned subtotal 20");
nearly(s2.tip, 4, "tip 4");
nearly(s2.grand, 26, "grand 26");
centsEqual(s2.people[0].itemTotal, 10, "P1 items 10");
centsEqual(s2.people[0].taxShare, 1, "P1 tax 1 (half)");
centsEqual(s2.people[0].tipShare, 2, "P1 tip 2");
centsEqual(s2.people[0].total, 13, "P1 total 13");
centsEqual(s2.unassigned.items, 10, "unassigned items 10");
centsEqual(s2.unassigned.total, 13, "unassigned total 13");
centsEqual(s2.people[1].total, 0, "P2 has nothing");
assert(
  P.toCents(s2.people[0].total) + P.toCents(s2.people[1].total) + P.toCents(s2.unassigned.total) === P.toCents(s2.grand),
  "unassigned case sums to grand"
);

// Penny remainder: 10 people split $10.00 subtotal + $0.01 tax? Better: 3 people split $10 item + 20% tip + odd tax
const s3 = P.computeSplit({
  items: [{ name: "App", price: 10, assignedTo: ["p1", "p2", "p3"] }],
  people: people(3),
  tax: 0.01,
  tipPercent: 20
});
// sub 10, tax 0.01, tip 2.00, grand 12.01
// each item 3.333..., tax 0.00333..., tip 0.666...
nearly(s3.grand, 12.01, "penny grand 12.01");
const s3sum = s3.people.reduce((s, p) => s + P.toCents(p.total), 0) + P.toCents(s3.unassigned.total);
assert(s3sum === P.toCents(12.01), "3-way split pennies sum to $12.01 (got " + s3sum + " cents)");
const totals = s3.people.map((p) => P.toCents(p.total)).sort((a, b) => a - b);
assert(totals[2] - totals[0] <= 1, "penny remainder differs by at most 1 cent: " + totals.join(","));
for (const p of s3.people) {
  centsEqual(p.itemTotal + p.taxShare + p.tipShare, p.total, p.name + " penny components");
}

// Auto-grat uses receipt amount, not 20%
const s4 = P.computeSplit({
  items: [{ name: "Bowl", price: 54.5, assignedTo: ["p1"] }],
  people: people(1),
  tax: 4.69,
  tipPercent: 20,
  gratuityOnReceipt: true,
  receiptGrat: 9.81
});
centsEqual(s4.tip, 9.81, "uses receipt auto-grat 9.81 not 20%");
centsEqual(s4.grand, 54.5 + 4.69 + 9.81, "auto-grat grand");
centsEqual(s4.people[0].total, s4.grand, "single person pays grand");

// 11-person even split of a pitcher + individual items, 20%
const eleven = people(11);
const items11 = [
  { name: "Pitcher IPA", price: 24, assignedTo: eleven.map((p) => p.id) },
  { name: "Burger", price: 17, assignedTo: ["p1"] },
  { name: "Salad", price: 16, assignedTo: ["p2"] }
];
const s5 = P.computeSplit({
  items: items11,
  people: eleven,
  tax: 4.66,
  tipPercent: 20
});
nearly(s5.subtotal, 57, "11-party subtotal 57");
nearly(s5.tip, 11.4, "20% of 57");
const s5sum = s5.people.reduce((s, p) => s + P.toCents(p.total), 0) + P.toCents(s5.unassigned.total);
assert(s5sum === P.toCents(s5.grand), "11-person split sums to grand");
assert(s5.people.every((p) => Math.abs(p.itemTotal + p.taxShare + p.tipShare - p.total) < 0.001), "all 11 component sums match");

// custom tip amount
const s6 = P.computeSplit({
  items: [{ name: "X", price: 100, assignedTo: ["p1"] }],
  people: people(1),
  tax: 8,
  tipPercent: 20,
  customTipAmount: true,
  tipAmount: 15
});
centsEqual(s6.tip, 15, "custom tip amount 15");
centsEqual(s6.grand, 123, "custom tip grand 123");


// Qty split into units with penny remainder
const units = P.splitIntoUnits({ name: "3 Margaritas", price: 10, qty: 3 });
assert(units.length === 3, "3 Margaritas -> 3 units");
assert(units[0].name === "Margaritas (1/3)", "unit name " + units[0].name);
centsEqual(units[0].price + units[1].price + units[2].price, 10, "unit prices sum to 10");
const prices = units.map((u) => P.toCents(u.price)).sort((a,b)=>a-b);
assert(prices[0] === 333 && prices[2] === 334, "unit pennies 3.33/3.33/3.34 got " + prices);

// trailingPrice and classify helpers
assert(P.trailingPrice("2 Tacos 18.00").price === 18, "trailing 18.00");
assert(P.classifyName("Auto Gratuity 18%") === "gratuity", "classify auto grat");
assert(P.classifyName("Suggested Tip 20%") === "ignore", "classify suggested tip ignore");
assert(P.classifyName("Sales Tax") === "tax", "classify tax");
assert(P.classifyName("House Burger") === "item", "classify item");

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
