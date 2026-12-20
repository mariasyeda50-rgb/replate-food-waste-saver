// Name: Maria Syeda | Roll Number: [Your Roll Number]

// 1. Declare variables using const (unchanging) and let (changeable)
const cafeName = "Campus Cafe";
const taxRate = 0.05; // 5% tax rate
let isCafeOpen = true;

// 2. Menu array with at least six objects
const menu = [
  { name: "Zinger Burger", price: 550, category: "meals", available: true },
  { name: "Club Sandwich", price: 420, category: "meals", available: true },
  { name: "Crispy Fries", price: 250, category: "snacks", available: true },
  { name: "Chicken Patties", price: 180, category: "snacks", available: false },
  { name: "Cold Coffee", price: 350, category: "drinks", available: true },
  { name: "Mint Lemonade", price: 220, category: "drinks", available: true }
];

// 3. Print data types using typeof
console.log("=== Data Types ===");
console.log("cafeName type:", typeof cafeName);
console.log("taxRate type:", typeof taxRate);
console.log("isCafeOpen type:", typeof isCafeOpen);
console.log("menu type:", typeof menu);

// 4. Calculate bill including tax (arithmetic operators: *, +)
function calculateBill(price, quantity) {
  const subtotal = price * quantity;
  const totalWithTax = subtotal + subtotal * taxRate;
  return totalWithTax;
}

// 5. Display all available menu items and their prices using a loop
console.log("\n=== Available Menu Items ===");
for (let i = 0; i < menu.length; i++) {
  if (menu[i].available === true) {
    console.log(`${menu[i].name} (${menu[i].category}) - Rs. ${menu[i].price}`);
  }
}

// 6. Apply discount based on total (comparison & logical operators: >, >=, <=, &&)
function applyDiscount(total) {
  let discountRate = 0;

  if (total > 1000) {
    discountRate = 0.10; // 10% discount
  } else if (total >= 500 && total <= 1000) {
    discountRate = 0.05; // 5% discount
  }

  const discountAmount = total * discountRate;
  const finalAmount = total - discountAmount;
  return finalAmount;
}

// 7. Check cafe status; if open, calculate order for two menu items
console.log("\n=== Order & Billing ===");
if (!isCafeOpen) {
  console.log("Cafe is closed");
} else {
  const item1 = menu[0]; // Zinger Burger (550)
  const item1Qty = 2;
  const item2 = menu[4]; // Cold Coffee (350)
  const item2Qty = 1;

  // Ensure both ordered items are available before proceeding
  if (item1.available && item2.available) {
    const bill1 = calculateBill(item1.price, item1Qty);
    const bill2 = calculateBill(item2.price, item2Qty);
    const combinedWithTax = bill1 + bill2;
    const discountedTotal = applyDiscount(combinedWithTax);

    console.log(`Order 1: ${item1Qty} x ${item1.name} -> Rs. ${bill1.toFixed(2)} (incl. tax)`);
    console.log(`Order 2: ${item2Qty} x ${item2.name} -> Rs. ${bill2.toFixed(2)} (incl. tax)`);
    console.log(`Combined Total (with 5% tax): Rs. ${combinedWithTax.toFixed(2)}`);
    console.log(`Final Bill (after discount): Rs. ${discountedTotal.toFixed(2)}`);
  } else {
    console.log("One or more ordered items are currently unavailable.");
  }
}

// 8. Count items per category using a loop and store in an object
const categoryCounts = {};
for (const item of menu) {
  if (categoryCounts[item.category]) {
    categoryCounts[item.category] += 1;
  } else {
    categoryCounts[item.category] = 1;
  }
}
console.log("\n=== Category Counts ===");
console.log(categoryCounts);

// 9. Global vs. local scope with the same variable name
let counterDiscount = 50; // Global variable

function showScopeDifference() {
  let counterDiscount = 150; // Local variable shadowing global variable
  console.log("Inside function (local counterDiscount):", counterDiscount);
}

console.log("\n=== Global vs. Local Scope ===");
console.log("Outside function before call (global counterDiscount):", counterDiscount);
showScopeDifference();
console.log("Outside function after call (global counterDiscount):", counterDiscount);

// 10. Explicit demonstration of arithmetic, comparison, and logical operators
const sampleA = 12;
const sampleB = 4;
const arithCheck = (sampleA + sampleB - 2) * 2 / sampleB; // +, -, *, /
const compCheck = sampleA > sampleB && sampleB < 10; // >, <, &&
const logicCheck = compCheck || false; // ||

console.log("\n=== Operator Checks ===");
console.log("Arithmetic result:", arithCheck);
console.log("Comparison + logical result:", logicCheck);