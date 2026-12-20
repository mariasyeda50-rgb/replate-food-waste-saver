
const productsData = [
  { id: 1, name: "Basmati Rice 5kg", category: "Grains & Rice", price: 1850, stock: 8 },
  { id: 2, name: "Cooking Oil 3L", category: "Oils & Ghee", price: 1450, stock: 5 },
  { id: 3, name: "Farm Fresh Milk 1L", category: "Dairy & Eggs", price: 280, stock: 12 },
  { id: 4, name: "Brown Eggs (12 pcs)", category: "Dairy & Eggs", price: 340, stock: 0 }, // Out of stock product
  { id: 5, name: "Wheat Flour 10kg", category: "Grains & Rice", price: 1200, stock: 10 },
  { id: 6, name: "Organic White Sugar 1kg", category: "Pantry Staples", price: 160, stock: 15 },
  { id: 7, name: "Green Tea Pack 100g", category: "Beverages", price: 420, stock: 4 },
  { id: 8, name: "Dark Roast Coffee 200g", category: "Beverages", price: 950, stock: 6 }
];

let cart = [];

const productsGrid = document.getElementById('products-grid');
const noProductsMsg = document.getElementById('no-products-msg');
const searchInput = document.getElementById('search-input');
const categorySelect = document.getElementById('category-select');
const headerCartCount = document.getElementById('header-cart-count');

const cartTable = document.getElementById('cart-table');
const cartTbody = document.getElementById('cart-tbody');
const emptyCartMsg = document.getElementById('empty-cart-msg');

const membershipSelect = document.getElementById('membership-select');
const billSubtotal = document.getElementById('bill-subtotal');
const billVolumeDiscount = document.getElementById('bill-volume-discount');
const billMembershipDiscount = document.getElementById('bill-membership-discount');
const billDelivery = document.getElementById('bill-delivery');
const billExpensiveItem = document.getElementById('bill-expensive-item');
const billGrandTotal = document.getElementById('bill-grand-total');

const btnGenerateReceipt = document.getElementById('btn-generate-receipt');
const btnClearCart = document.getElementById('btn-clear-cart');
const receiptContainer = document.getElementById('receipt-container');
const receiptOutput = document.getElementById('receipt-output');
const notification = document.getElementById('notification');

/**
 * XSS Security Helper: Escape text before inserting into DOM (Requirement 14)
 */
function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Show temporary feedback banner (Requirement 4)
 */
function showNotification(message, isSuccess = true) {
  notification.textContent = message;
  notification.className = `notification ${isSuccess ? 'success' : 'error'}`;
  
  // Auto clear notification after 4 seconds
  clearTimeout(window.notificationTimeout);
  window.notificationTimeout = setTimeout(() => {
    notification.className = 'notification hidden';
  }, 4000);
}

/**
 * Requirement 5: Dynamically populate category dropdown from product data
 */
function populateCategories() {
  const categories = Array.from(new Set(productsData.map(p => p.category)));
  categories.sort();

  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    categorySelect.appendChild(option);
  });
}

/**
 * Requirement 3 & 6: Render product cards based on filter and search
 */
function renderProducts() {
  const searchTerm = searchInput.value.trim().toLowerCase();
  const selectedCategory = categorySelect.value;

  // Filter products by category and search text
  const filteredProducts = productsData.filter(product => {
    const matchesCategory = (selectedCategory === 'ALL' || product.category === selectedCategory);
    const matchesSearch = product.name.toLowerCase().includes(searchTerm);
    return matchesCategory && matchesSearch;
  });

  productsGrid.innerHTML = '';

  if (filteredProducts.length === 0) {
    noProductsMsg.classList.remove('hidden');
    return;
  }

  noProductsMsg.classList.add('hidden');

  filteredProducts.forEach(product => {
    const card = document.createElement('div');
    card.className = 'product-card';

    const isOutOfStock = product.stock === 0;

    card.innerHTML = `
      <div>
        <h3>${escapeHTML(product.name)}</h3>
        <span class="product-category">${escapeHTML(product.category)}</span>
        <div class="product-price">Rs. ${product.price.toLocaleString()}</div>
        <div class="product-stock ${isOutOfStock ? 'out-of-stock' : ''}">
          ${isOutOfStock ? 'Out of Stock' : `Remaining Stock: ${product.stock}`}
        </div>
      </div>
      <button 
        class="btn btn-add" 
        ${isOutOfStock ? 'disabled' : ''} 
        onclick="addToCart(${product.id})">
        ${isOutOfStock ? 'Unavailable' : 'Add to Cart'}
      </button>
    `;

    productsGrid.appendChild(card);
  });
}

/**
 * Requirements 3, 4, & 7: Add item to cart with stock validation
 */
function addToCart(productId) {
  const product = productsData.find(p => p.id === productId);
  if (!product) return;

  const cartItem = cart.find(item => item.id === productId);
  const currentInCart = cartItem ? cartItem.quantity : 0;

  // Requirement 4: Prevent adding more than available stock
  if (currentInCart >= product.stock) {
    showNotification(`Cannot add more. Only ${product.stock} unit(s) of "${product.name}" are available in stock.`, false);
    return;
  }

  if (cartItem) {
    cartItem.quantity += 1;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: product.price,
      quantity: 1
    });
  }

  showNotification(`Added 1 unit of "${product.name}" to cart.`, true);
  
  // Hide old receipt on dynamic cart change
  receiptContainer.classList.add('hidden');

  updateUI();
}

/**
 * Requirement 7: Remove product line from cart completely
 */
function removeFromCart(productId) {
  const product = cart.find(item => item.id === productId);
  if (product) {
    showNotification(`Removed "${product.name}" from cart.`, true);
  }
  
  cart = cart.filter(item => item.id !== productId);
  
  // Hide old receipt on dynamic cart change
  receiptContainer.classList.add('hidden');

  updateUI();
}

/**
 * Requirement 13: Clear whole cart
 */
function clearCart() {
  if (cart.length === 0) {
    showNotification("Cart is already empty.", false);
    return;
  }

  cart = [];
  receiptContainer.classList.add('hidden');
  showNotification("Cart cleared successfully.", true);
  updateUI();
}

/**
 * Requirement 8: Calculate total item units in cart
 */
function getTotalCartUnits() {
  return cart.reduce((total, item) => total + item.quantity, 0);
}

/**
 * Requirement 7 & 8: Render cart table
 */
function renderCartTable() {
  cartTbody.innerHTML = '';

  if (cart.length === 0) {
    cartTable.classList.add('hidden');
    emptyCartMsg.classList.remove('hidden');
    return;
  }

  cartTable.classList.remove('hidden');
  emptyCartMsg.classList.add('hidden');

  cart.forEach((item, index) => {
    const lineTotal = item.price * item.quantity;
    const tr = document.createElement('tr');

    tr.innerHTML = `
      <td>${index + 1}</td>
      <td>${escapeHTML(item.name)}</td>
      <td>Rs. ${item.price.toLocaleString()}</td>
      <td>${item.quantity}</td>
      <td>Rs. ${lineTotal.toLocaleString()}</td>
      <td>
        <button class="btn btn-remove" onclick="removeFromCart(${item.id})">Remove</button>
      </td>
    `;

    cartTbody.appendChild(tr);
  });
}

/**
 * Requirements 9, 10, & 11: Compute Bill Details
 */
function calculateBill() {
  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  // Volume Discount: 10% if Subtotal >= 5000, 5% if Subtotal >= 2000
  let volumeRate = 0;
  if (subtotal >= 5000) {
    volumeRate = 0.10;
  } else if (subtotal >= 2000) {
    volumeRate = 0.05;
  }
  const volumeDiscount = subtotal * volumeRate;

  // Membership Discount: Regular (0%), Silver (5%), Gold (10%)
  const membershipLevel = membershipSelect.value;
  let membershipRate = 0;
  if (membershipLevel === 'Silver') {
    membershipRate = 0.05;
  } else if (membershipLevel === 'Gold') {
    membershipRate = 0.10;
  }
  const membershipDiscount = subtotal * membershipRate;

  const totalDiscounts = volumeDiscount + membershipDiscount;
  const amountAfterDiscounts = subtotal - totalDiscounts;

  // Delivery Charge: Rs. 200, free if amount remaining after both discounts >= Rs. 3000 (0 if cart empty)
  let deliveryCharge = 0;
  if (cart.length > 0) {
    deliveryCharge = (amountAfterDiscounts >= 3000) ? 0 : 200;
  }

  const grandTotal = amountAfterDiscounts + deliveryCharge;

  // Most Expensive Product in Cart (Requirement 11)
  let mostExpensiveName = "None";
  if (cart.length > 0) {
    const mostExpensiveItem = cart.reduce((max, item) => item.price > max.price ? item : max, cart[0]);
    mostExpensiveName = `${mostExpensiveItem.name} (Rs. ${mostExpensiveItem.price.toLocaleString()})`;
  }

  return {
    subtotal,
    volumeRate,
    volumeDiscount,
    membershipLevel,
    membershipRate,
    membershipDiscount,
    totalDiscounts,
    amountAfterDiscounts,
    deliveryCharge,
    grandTotal,
    mostExpensiveName
  };
}

/**
 * Update Bill Display UI
 */
function updateBillDisplay() {
  const bill = calculateBill();

  billSubtotal.textContent = `Rs. ${bill.subtotal.toLocaleString()}`;
  billVolumeDiscount.textContent = `Rs. ${bill.volumeDiscount.toLocaleString()} (${bill.volumeRate * 100}%)`;
  billMembershipDiscount.textContent = `Rs. ${bill.membershipDiscount.toLocaleString()} (${bill.membershipRate * 100}%)`;
  
  if (cart.length === 0) {
    billDelivery.textContent = "Rs. 0";
  } else {
    billDelivery.textContent = bill.deliveryCharge === 0 ? "FREE (Orders >= Rs. 3,000)" : `Rs. ${bill.deliveryCharge}`;
  }

  billExpensiveItem.textContent = bill.mostExpensiveName;
  billGrandTotal.textContent = `Rs. ${bill.grandTotal.toLocaleString()}`;
}

/**
 * Requirement 12: Generate Plain Text Receipt
 */
function generateReceipt() {
  if (cart.length === 0) {
    showNotification("Cannot generate receipt. Your cart is empty!", false);
    receiptContainer.classList.add('hidden');
    return;
  }

  const bill = calculateBill();

  let receiptText = `====================================================\n`;
  receiptText += `               FRESHCART EXPRESS STORE              \n`;
  receiptText += `                  CUSTOMER RECEIPT                  \n`;
  receiptText += `====================================================\n\n`;

  receiptText += `PURCHASED ITEMS:\n`;
  receiptText += `----------------------------------------------------\n`;

  cart.forEach((item, index) => {
    const lineTotal = item.price * item.quantity;
    const num = (index + 1).toString().padStart(2, ' ');
    const name = item.name.padEnd(26, ' ');
    const qty = `x${item.quantity}`.padStart(5, ' ');
    const total = `Rs. ${lineTotal.toLocaleString()}`.padStart(10, ' ');
    
    receiptText += `${num}. ${name} ${qty} = ${total}\n`;
  });

  receiptText += `----------------------------------------------------\n`;
  receiptText += `Subtotal:                  Rs. ${bill.subtotal.toLocaleString()}\n`;
  receiptText += `Volume Discount:          -Rs. ${bill.volumeDiscount.toLocaleString()} (${bill.volumeRate * 100}%)\n`;
  receiptText += `Membership (${bill.membershipLevel.padEnd(7, ' ')}):    -Rs. ${bill.membershipDiscount.toLocaleString()} (${bill.membershipRate * 100}%)\n`;
  receiptText += `Total Discounts:          -Rs. ${bill.totalDiscounts.toLocaleString()}\n`;
  receiptText += `Delivery Charge:           Rs. ${bill.deliveryCharge.toLocaleString()}\n`;
  receiptText += `====================================================\n`;
  receiptText += `FINAL GRAND TOTAL:         Rs. ${bill.grandTotal.toLocaleString()}\n`;
  receiptText += `====================================================\n`;
  receiptText += `          Thank you for shopping with us!          \n`;

  receiptOutput.textContent = receiptText;
  receiptContainer.classList.remove('hidden');
  
  // Smooth scroll down to receipt
  receiptContainer.scrollIntoView({ behavior: 'smooth' });
}

/**
 * Master UI Refresher
 */
function updateUI() {
  headerCartCount.textContent = getTotalCartUnits();
  renderCartTable();
  updateBillDisplay();
}

/**
 * Application Initialization and Event Listeners
 */
function init() {
  populateCategories();
  renderProducts();
  updateUI();

  // Search filter event
  searchInput.addEventListener('input', renderProducts);

  // Category filter event
  categorySelect.addEventListener('change', renderProducts);

  // Membership level change listener (Requirement 10)
  membershipSelect.addEventListener('change', () => {
    updateBillDisplay();
    receiptContainer.classList.add('hidden'); // Clear previous receipt on change
  });

  // Action Buttons
  btnGenerateReceipt.addEventListener('click', generateReceipt);
  btnClearCart.addEventListener('click', clearCart);
}

// Run app on DOM Ready
document.addEventListener('DOMContentLoaded', init);