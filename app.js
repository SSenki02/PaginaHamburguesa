const API_URL = "api.php";

/* ==========================================================================
   DATOS POR DEFECTO (RESPALDO LOCAL SI NO ESTÁ EN SERVIDOR PHP)
   ========================================================================== */
const DEFAULT_USERS = [
  { id: 1, usuario: "cajero1", password: "1234", nombre: "Ana López (Admin / Cajero)", rol: "cajero" },
  { id: 2, usuario: "cocinero1", password: "1234", nombre: "Carlos Ruiz (Cocinero)", rol: "cocinero" }
];

const DEFAULT_PRODUCTS = [
  { id: 1, name: "Clásica de la Casa", category: "hamburguesas", price: 115.00, stock: 30, minStock: 8, desc: "Carne res 150g, queso cheddar fundido, lechuga, jitomate y aderezo especial." },
  { id: 2, name: "Doble Cheddar & Tocino", category: "hamburguesas", price: 155.00, stock: 22, minStock: 6, desc: "Doble carne a la parrilla, doble queso cheddar, tocino crujiente y cebolla caramelizada." },
  { id: 3, name: "BBQ Crunch Burger", category: "hamburguesas", price: 145.00, stock: 18, minStock: 5, desc: "Carne res 150g, aros de cebolla empanizados, queso americano y salsa BBQ ahumada." },
  { id: 4, name: "Pollo Crispy Picante", category: "hamburguesas", price: 130.00, stock: 15, minStock: 5, desc: "Pechuga empanizada crujiente, pepinillos, col morada y mayonesa chipotle." },
  { id: 5, name: "Papas Gajo Sazonadas", category: "complementos", price: 55.00, stock: 40, minStock: 10, desc: "Porción generosa de papas gajo con especias de la casa y dip de queso." },
  { id: 6, name: "Aros de Cebolla (8 pzas)", category: "complementos", price: 60.00, stock: 25, minStock: 8, desc: "Aros dorados y crujientes acompañados de aderezo ranch." },
  { id: 7, name: "Malteada de Vainilla / Fresa", category: "bebidas", price: 75.00, stock: 20, minStock: 5, desc: "Cremosa malteada artesanal coronada con crema batida." },
  { id: 8, name: "Refresco Artesanal 500ml", category: "bebidas", price: 45.00, stock: 50, minStock: 12, desc: "Cola, naranja natural o limonada mineral bien fría." },
  { id: 9, name: "Brownie Caliente con Helado", category: "postres", price: 68.00, stock: 14, minStock: 4, desc: "Brownie de chocolate semiamargo con bola de helado de vainilla." }
];

/* ==========================================================================
   ESTADO DE LA APLICACIÓN
   ========================================================================== */
let currentUser = null;
let products = [];
let orders = [];
let cart = [];
let currentCategory = "todos";
let selectedPaymentMethod = "Efectivo";
let nextOrderNumber = 101;
let isDatabaseOnline = false;
let syncIntervalId = null;
let knownReadyIds = new Set();

/* ==========================================================================
   UTILIDADES DE FECHA, MONEDA Y NOTIFICACIÓN SONORA
   ========================================================================== */
function formatMoney(amount) {
  return "$" + Number(amount).toFixed(2);
}

function getTodayDateISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentTimeStr() {
  return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
}

function playReadyBell() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch (e) {
    // El navegador bloquea audio si no hubo interacción previa
  }
}

function showToast(message) {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3800);
}

function getCategoryIconSVG(category) {
  if (category === "hamburguesas") {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none">
      <path d="M5 14C5 9 9.8 6 16 6C22.2 6 27 9 27 14H5Z" fill="#F59E0B"/>
      <path d="M4 16.5C6.5 15 8.5 18 11 16.5C13.5 15 15.5 18 18 16.5C20.5 15 22.5 18 28 16.5" stroke="#16A34A" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="5" y="19" width="22" height="4" rx="2" fill="#78350F"/>
      <path d="M6 24.5H26C26 26.5 24.2 28 21.5 28H10.5C7.8 28 6 26.5 6 24.5Z" fill="#FBBF24"/>
    </svg>`;
  }
  if (category === "complementos") {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none">
      <rect x="9" y="6" width="3" height="12" rx="1.5" fill="#FBBF24"/>
      <rect x="14.5" y="4" width="3" height="14" rx="1.5" fill="#F59E0B"/>
      <rect x="20" y="7" width="3" height="11" rx="1.5" fill="#FBBF24"/>
      <path d="M7 15H25L23 27H9L7 15Z" fill="#DC2626"/>
    </svg>`;
  }
  if (category === "bebidas") {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none">
      <path d="M18 4L15 11" stroke="#DC2626" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="9" y="10" width="14" height="3" rx="1.5" fill="#FDE68A"/>
      <path d="M10 13H22L20.5 27H11.5L10 13Z" fill="#F97316"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none">
    <circle cx="16" cy="11" r="5" fill="#FEF3C7" stroke="#F59E0B" stroke-width="1.5"/>
    <path d="M7 17H25L23 26H9L7 17Z" fill="#78350F"/>
  </svg>`;
}

/* ==========================================================================
   AUTENTICACIÓN Y CONTROL DE ACCESO POR ROL
   ========================================================================== */
function quickFillLogin(user, pass) {
  document.getElementById("login-user").value = user;
  document.getElementById("login-pass").value = pass;
}

async function handleLogin(event) {
  event.preventDefault();
  const usuario = document.getElementById("login-user").value.trim();
  const password = document.getElementById("login-pass").value.trim();

  try {
    const res = await fetch(`${API_URL}?action=login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, password })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        isDatabaseOnline = true;
        startSession(data.user);
        return;
      }
    } else if (res.status === 401) {
      showToast("Usuario o contraseña incorrectos.");
      return;
    }
  } catch (err) {
    isDatabaseOnline = false;
  }

  const localUser = DEFAULT_USERS.find((u) => u.usuario === usuario && u.password === password);
  if (localUser) {
    startSession(localUser);
  } else {
    showToast("Credenciales inválidas. Usa cajero1 / 1234 o cocinero1 / 1234.");
  }
}

async function startSession(user) {
  currentUser = user;
  sessionStorage.setItem("hamburguesas_user", JSON.stringify(user));

  document.getElementById("login-screen").style.display = "none";
  document.getElementById("app-shell").style.display = "block";
  document.getElementById("current-user-label").textContent = `${user.nombre} · Rol: ${user.rol.toUpperCase()}`;

  setupRoleNavigation(user.rol);
  await loadData(true);

  if (user.rol === "cajero") {
    switchView("cashier");
  } else {
    switchView("cook");
  }

  // Sincronización periódica cada 4 segundos para compartir estados y notificaciones en vivo
  if (syncIntervalId) clearInterval(syncIntervalId);
  syncIntervalId = setInterval(() => {
    if (currentUser) loadData(false);
  }, 4000);
}

function logout() {
  currentUser = null;
  cart = [];
  knownReadyIds.clear();
  if (syncIntervalId) clearInterval(syncIntervalId);
  sessionStorage.removeItem("hamburguesas_user");
  document.getElementById("app-shell").style.display = "none";
  document.getElementById("login-screen").style.display = "grid";
  document.getElementById("login-form").reset();
}

function setupRoleNavigation(rol) {
  const nav = document.getElementById("role-tabs-nav");

  if (rol === "cajero") {
    nav.innerHTML = `
      <button class="role-tab active" data-view="cashier" onclick="switchView('cashier')">
        <span>🧾 Caja y Ventas</span>
        <span class="count-pill" id="badge-ready-count">0</span>
      </button>
      <button class="role-tab" data-view="history" onclick="switchView('history')">
        <span>📊 Historial y Métricas</span>
      </button>
    `;
  } else {
    nav.innerHTML = `
      <button class="role-tab active" data-view="cook" onclick="switchView('cook')">
        <span>🍳 Estación de Cocina</span>
        <span class="count-pill" id="badge-cook-count">0</span>
      </button>
      <button class="role-tab" data-view="inventory" onclick="switchView('inventory')">
        <span>📦 Inventario</span>
        <span class="count-pill" id="badge-inv-count">0</span>
      </button>
    `;
  }
}

function switchView(viewName) {
  if (currentUser.rol === "cajero" && !["cashier", "history"].includes(viewName)) return;
  if (currentUser.rol === "cocinero" && !["cook", "inventory"].includes(viewName)) return;

  document.querySelectorAll(".view-section").forEach((sec) => sec.classList.remove("active"));
  document.querySelectorAll(".role-tab").forEach((btn) => btn.classList.remove("active"));

  const targetSec = document.getElementById(`view-${viewName}`);
  const targetTab = document.querySelector(`.role-tab[data-view="${viewName}"]`);
  if (targetSec) targetSec.classList.add("active");
  if (targetTab) targetTab.classList.add("active");

  renderAll();
}

/* ==========================================================================
   CARGA Y SINCRONIZACIÓN DE DATOS + NOTIFICACIÓN DE PEDIDOS LISTOS
   ========================================================================== */
async function loadData(isInitialLoad = false) {
  try {
    const [prodRes, ordRes] = await Promise.all([
      fetch(`${API_URL}?action=products`),
      fetch(API_URL)
    ]);

    if (prodRes.ok && ordRes.ok) {
      products = await prodRes.json();
      orders = await ordRes.json();
      isDatabaseOnline = true;
    } else {
      throw new Error("Sin conexión a API");
    }
  } catch (e) {
    isDatabaseOnline = false;
    products = JSON.parse(localStorage.getItem("hamburguesas_products")) || JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
    orders = JSON.parse(localStorage.getItem("hamburguesas_orders")) || [];
  }

  // Asegurar que órdenes antiguas tengan fecha ISO
  orders.forEach((o) => {
    if (!o.date) o.date = getTodayDateISO();
  });

  if (orders.length > 0) {
    const maxNum = Math.max(...orders.map((o) => parseInt(o.id.replace("ORD-", ""), 10) || 100));
    nextOrderNumber = maxNum + 1;
  } else {
    nextOrderNumber = 101;
  }

  // Notificar al Administrador/Cajero si cocina marcó un nuevo pedido como TERMINADO
  const readyOrders = orders.filter((o) => o.status === "terminada");
  if (isInitialLoad) {
    readyOrders.forEach((o) => knownReadyIds.add(o.id));
  } else if (currentUser && currentUser.rol === "cajero") {
    readyOrders.forEach((o) => {
      if (!knownReadyIds.has(o.id)) {
        knownReadyIds.add(o.id);
        playReadyBell();
        showToast(`🔔 ¡Cocina notificó que la orden ${o.id} (${o.customer}) está LISTA!`);
      }
    });
  }

  renderAll();
}

function saveLocalFallback() {
  localStorage.setItem("hamburguesas_products", JSON.stringify(products));
  localStorage.setItem("hamburguesas_orders", JSON.stringify(orders));
}

/* ==========================================================================
   ADMINISTRADOR / CAJERO: AGREGAR NUEVO PRODUCTO AL CATÁLOGO
   ========================================================================== */
function openNewProductModal() {
  document.getElementById("new-product-form").reset();
  document.getElementById("new-product-modal").classList.add("open");
}

async function saveNewProduct(event) {
  event.preventDefault();
  const newProd = {
    name: document.getElementById("prod-name").value.trim(),
    category: document.getElementById("prod-category").value,
    price: parseFloat(document.getElementById("prod-price").value),
    stock: parseInt(document.getElementById("prod-stock").value, 10),
    minStock: parseInt(document.getElementById("prod-min-stock").value, 10),
    desc: document.getElementById("prod-desc").value.trim()
  };

  if (isDatabaseOnline) {
    try {
      const res = await fetch(`${API_URL}?action=products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newProd)
      });
      const data = await res.json();
      if (data.success) {
        newProd.id = data.id;
        products.push(newProd);
      }
    } catch (err) {
      showToast("Error al guardar producto en MySQL.");
      return;
    }
  } else {
    newProd.id = products.length ? Math.max(...products.map((p) => p.id)) + 1 : 1;
    products.push(newProd);
    saveLocalFallback();
  }

  closeModal("new-product-modal");
  renderAll();
  showToast(`Producto "${newProd.name}" agregado al catálogo.`);
}

/* ==========================================================================
   ADMINISTRADOR / CAJERO: CATÁLOGO, CARRITO Y COBRO
   ========================================================================== */
function filterCategory(category) {
  currentCategory = category;
  document.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cat === category);
  });
  renderProducts();
}

function renderProducts() {
  const grid = document.getElementById("products-grid");
  if (!grid) return;

  const filtered = currentCategory === "todos"
    ? products
    : products.filter((p) => p.category === currentCategory);

  grid.innerHTML = filtered.map((product) => {
    const outOfStock = product.stock <= 0;
    return `
      <article class="product-card ${outOfStock ? "out-of-stock" : ""}" onclick="${outOfStock ? "" : `addToCart(${product.id})`}">
        <div>
          <div class="product-top">
            <div class="product-icon">${getCategoryIconSVG(product.category)}</div>
            <span class="product-cat-tag">${product.category}</span>
          </div>
          <h4>${product.name}</h4>
          <p>${product.desc}</p>
          <div class="stock-caption">Disponibles: ${product.stock} pzas</div>
        </div>
        <div class="product-bottom">
          <span class="product-price">${formatMoney(product.price)}</span>
          <button type="button" class="btn-add-mini" ${outOfStock ? "disabled" : ""}>
            ${outOfStock ? "Agotado" : "+ Agregar"}
          </button>
        </div>
      </article>
    `;
  }).join("");
}

function addToCart(productId) {
  const product = products.find((p) => p.id === productId);
  if (!product || product.stock <= 0) return;

  const existing = cart.find((item) => item.id === productId);
  if (existing) {
    if (existing.qty >= product.stock) {
      showToast(`Solo hay ${product.stock} unidades disponibles de ${product.name}.`);
      return;
    }
    existing.qty += 1;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: product.price,
      qty: 1,
      note: ""
    });
  }
  renderCart();
}

function updateQty(index, delta) {
  const item = cart[index];
  const product = products.find((p) => p.id === item.id);

  if (delta > 0 && product && item.qty + delta > product.stock) {
    showToast(`Stock máximo alcanzado (${product.stock} pzas).`);
    return;
  }

  item.qty += delta;
  if (item.qty <= 0) cart.splice(index, 1);
  renderCart();
}

function updateItemNote(index, value) {
  cart[index].note = value;
}

function clearCart() {
  cart = [];
  const nameInput = document.getElementById("customer-name");
  if (nameInput) nameInput.value = "";
  renderCart();
}

function getCartTotals() {
  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const tax = subtotal * 0.16;
  const total = subtotal + tax;
  return { subtotal, tax, total };
}

function renderCart() {
  const listEl = document.getElementById("cart-items-list");
  if (!listEl) return;

  document.getElementById("next-folio-label").textContent = `Siguiente Folio: #ORD-${nextOrderNumber}`;

  if (cart.length === 0) {
    listEl.innerHTML = `
      <div class="empty-cart">
        <p>Aún no hay productos en la orden.</p>
        <span>Toca cualquier tarjeta del menú para comenzar.</span>
      </div>`;
  } else {
    listEl.innerHTML = cart.map((item, idx) => `
      <div class="cart-item">
        <div class="cart-item-main">
          <div class="cart-item-info">
            <strong>${item.name}</strong>
            <span>${formatMoney(item.price)} c/u · Subtotal: ${formatMoney(item.price * item.qty)}</span>
          </div>
          <div class="qty-controls">
            <button type="button" class="qty-btn" onclick="updateQty(${idx}, -1)">-</button>
            <strong>${item.qty}</strong>
            <button type="button" class="qty-btn" onclick="updateQty(${idx}, 1)">+</button>
          </div>
        </div>
        <input type="text" class="note-input" placeholder="Nota de cocina (ej. sin cebolla)..." value="${item.note}" oninput="updateItemNote(${idx}, this.value)" />
      </div>
    `).join("");
  }

  const { subtotal, tax, total } = getCartTotals();
  document.getElementById("cart-subtotal").textContent = formatMoney(subtotal);
  document.getElementById("cart-tax").textContent = formatMoney(tax);
  document.getElementById("cart-total").textContent = formatMoney(total);
  document.getElementById("btn-open-checkout").disabled = cart.length === 0;
}

function openCheckoutModal() {
  if (cart.length === 0) return;
  const customer = document.getElementById("customer-name").value.trim() || "Cliente Mostrador";
  const type = document.getElementById("order-type").value;
  const { total } = getCartTotals();

  document.getElementById("chk-customer").textContent = customer;
  document.getElementById("chk-type").textContent = type;
  document.getElementById("chk-total").textContent = formatMoney(total);

  document.getElementById("cash-received").value = total.toFixed(2);
  selectPaymentMethod("Efectivo");
  calculateChange();
  document.getElementById("checkout-modal").classList.add("open");
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove("open");
}

function selectPaymentMethod(method) {
  selectedPaymentMethod = method;
  document.querySelectorAll(".pay-method-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.method === method);
  });
  document.getElementById("cash-section").style.display = method === "Efectivo" ? "block" : "none";
  calculateChange();
}

function setCashExact() {
  const { total } = getCartTotals();
  document.getElementById("cash-received").value = total.toFixed(2);
  calculateChange();
}

function setCashAmount(amount) {
  document.getElementById("cash-received").value = amount.toFixed(2);
  calculateChange();
}

function calculateChange() {
  const { total } = getCartTotals();
  const confirmBtn = document.getElementById("btn-confirm-payment");

  if (selectedPaymentMethod === "Tarjeta") {
    document.getElementById("cash-change").textContent = "$0.00";
    confirmBtn.disabled = false;
    return;
  }

  const received = parseFloat(document.getElementById("cash-received").value) || 0;
  const change = received - total;

  if (change < -0.009) {
    document.getElementById("cash-change").textContent = "Monto insuficiente";
    confirmBtn.disabled = true;
  } else {
    document.getElementById("cash-change").textContent = formatMoney(Math.max(0, change));
    confirmBtn.disabled = false;
  }
}

async function processPayment() {
  const customer = document.getElementById("customer-name").value.trim() || "Cliente Mostrador";
  const type = document.getElementById("order-type").value;
  const { subtotal, tax, total } = getCartTotals();

  const received = selectedPaymentMethod === "Efectivo"
    ? parseFloat(document.getElementById("cash-received").value) || total
    : total;
  const change = Math.max(0, received - total);

  const newOrder = {
    id: `ORD-${nextOrderNumber}`,
    customer,
    type,
    items: JSON.parse(JSON.stringify(cart)),
    subtotal,
    tax,
    total,
    paymentMethod: selectedPaymentMethod,
    cashReceived: received,
    change,
    status: "pendiente",
    date: getTodayDateISO(),
    createdAt: getCurrentTimeStr(),
    deliveredAt: null
  };

  if (isDatabaseOnline) {
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newOrder)
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error("Error BD");
    } catch (err) {
      showToast("Error al guardar venta en la base de datos.");
      return;
    }
  }

  newOrder.items.forEach((item) => {
    const p = products.find((prod) => prod.id === item.id);
    if (p) p.stock = Math.max(0, p.stock - item.qty);
  });

  nextOrderNumber++;
  orders.unshift(newOrder);
  if (!isDatabaseOnline) saveLocalFallback();

  closeModal("checkout-modal");
  clearCart();
  renderAll();
  showToast(`Orden ${newOrder.id} registrada y enviada a Cocina.`);
  openTicketsModal(newOrder.id);
}

function openTicketsModal(orderId) {
  const order = orders.find((o) => o.id === orderId);
  if (!order) return;

  const metaHTML = `
    <div class="receipt-line"><span>Folio:</span><strong>${order.id}</strong></div>
    <div class="receipt-line"><span>Fecha / Hora:</span><span>${order.date} ${order.createdAt}</span></div>
    <div class="receipt-line"><span>Cliente:</span><span>${order.customer}</span></div>
    <div class="receipt-line"><span>Modalidad:</span><strong>${order.type}</strong></div>
  `;

  const itemsHTML = order.items.map((item) => `
    <div class="receipt-line">
      <span>${item.qty}x ${item.name}</span>
      <span>${formatMoney(item.qty * item.price)}</span>
    </div>
    ${item.note ? `<div style="font-size:0.72rem;color:#b45309;margin-bottom:4px;">  * Nota: ${item.note}</div>` : ""}
  `).join("");

  const totalsHTML = `
    <div class="receipt-line"><span>Subtotal:</span><span>${formatMoney(order.subtotal)}</span></div>
    <div class="receipt-line"><span>IVA (16%):</span><span>${formatMoney(order.tax)}</span></div>
    <div class="receipt-line" style="font-size:0.95rem;font-weight:700;"><span>TOTAL:</span><span>${formatMoney(order.total)}</span></div>
    <div class="receipt-line"><span>Pago (${order.paymentMethod}):</span><span>${formatMoney(order.cashReceived)}</span></div>
    <div class="receipt-line"><span>Cambio:</span><span>${formatMoney(order.change)}</span></div>
  `;

  document.getElementById("ticket-client-meta").innerHTML = metaHTML;
  document.getElementById("ticket-client-items").innerHTML = itemsHTML;
  document.getElementById("ticket-client-totals").innerHTML = totalsHTML;

  document.getElementById("ticket-sup-meta").innerHTML = metaHTML;
  document.getElementById("ticket-sup-items").innerHTML = itemsHTML;
  document.getElementById("ticket-sup-totals").innerHTML = totalsHTML;

  document.getElementById("tickets-modal").classList.add("open");
}

/* ==========================================================================
   CAMBIOS DE ESTADO DE ORDEN
   ========================================================================== */
async function updateOrderStatus(orderId, newStatus, toastMsg) {
  if (isDatabaseOnline) {
    try {
      await fetch(API_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: orderId, status: newStatus })
      });
    } catch (err) {
      showToast("Error al sincronizar estado con la base de datos.");
      return;
    }
  }

  const order = orders.find((o) => o.id === orderId);
  if (order) {
    order.status = newStatus;
    if (newStatus === "entregada") {
      order.deliveredAt = getCurrentTimeStr();
      knownReadyIds.delete(orderId);
    }
  }

  if (!isDatabaseOnline) saveLocalFallback();
  renderAll();
  showToast(toastMsg);
}

function startCooking(orderId) {
  updateOrderStatus(orderId, "preparacion", `Orden ${orderId} en preparación en parrilla.`);
}

function finishCooking(orderId) {
  updateOrderStatus(orderId, "terminada", `Orden ${orderId} marcada como TERMINADA. Administrador notificado.`);
}

function deliverOrder(orderId) {
  updateOrderStatus(orderId, "entregada", `Orden ${orderId} entregada y retirada de pendientes.`);
}

/* ==========================================================================
   COCINERO: INVENTARIO
   ========================================================================== */
async function updateProductStock(productId) {
  const input = document.getElementById(`stock-input-${productId}`);
  const newStock = Math.max(0, parseInt(input.value, 10) || 0);

  if (isDatabaseOnline) {
    try {
      await fetch(`${API_URL}?action=stock`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: productId, stock: newStock })
      });
    } catch (err) {
      showToast("Error al actualizar stock en MySQL.");
      return;
    }
  }

  const prod = products.find((p) => p.id === productId);
  if (prod) prod.stock = newStock;
  if (!isDatabaseOnline) saveLocalFallback();

  renderAll();
  showToast(`Stock de "${prod.name}" actualizado a ${newStock} unidades.`);
}

/* ==========================================================================
   RENDERIZADO DE VISTAS Y REPORTES POR DÍA / PERIODO
   ========================================================================== */
function getStatusBadge(status) {
  const labels = {
    pendiente: "Pendiente",
    preparacion: "En Preparación",
    terminada: "Lista para Entregar",
    entregada: "Entregada"
  };
  return `<span class="status-pill status-${status}">${labels[status]}</span>`;
}

function renderCashierOrders() {
  const tbody = document.getElementById("admin-orders-tbody");
  if (!tbody) return;

  // Filtrar solo órdenes activas (las entregadas se retiran automáticamente de este listado)
  const activeOrders = orders.filter((o) => o.status !== "entregada");
  const readyOrders = activeOrders.filter((o) => o.status === "terminada");

  document.getElementById("admin-total-orders").textContent = `${activeOrders.length} activas`;

  const badgeReady = document.getElementById("badge-ready-count");
  if (badgeReady) badgeReady.textContent = readyOrders.length;

  const alertBanner = document.getElementById("ready-alert-banner");
  if (alertBanner) {
    if (readyOrders.length > 0) {
      alertBanner.style.display = "flex";
      document.getElementById("ready-alert-text").textContent =
        `Órdenes listas para entregar: ${readyOrders.map((o) => `${o.id} (${o.customer})`).join(", ")}`;
    } else {
      alertBanner.style.display = "none";
    }
  }

  if (activeOrders.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No hay órdenes pendientes en este momento.</td></tr>`;
    return;
  }

  tbody.innerHTML = activeOrders.map((order) => `
    <tr>
      <td><strong>${order.id}</strong></td>
      <td>${order.customer} <small style="color:var(--text-muted);">(${order.type})</small></td>
      <td>${order.items.reduce((s, i) => s + i.qty, 0)} art.</td>
      <td><strong>${formatMoney(order.total)}</strong></td>
      <td>${getStatusBadge(order.status)}</td>
      <td style="display:flex;gap:0.4rem;">
        <button class="btn-secondary-warm" style="padding:0.3rem 0.6rem;font-size:0.75rem;" onclick="openTicketsModal('${order.id}')">Tickets</button>
        ${order.status === "terminada" ? `<button class="btn-deliver-mini" onclick="deliverOrder('${order.id}')">Entregar ✓</button>` : ""}
      </td>
    </tr>
  `).join("");
}

function renderCookStation() {
  const activeOrders = orders.filter((o) => o.status === "pendiente" || o.status === "preparacion");
  const badgeCook = document.getElementById("badge-cook-count");
  if (badgeCook) badgeCook.textContent = activeOrders.length;

  const banner = document.getElementById("cook-active-banner");
  if (banner) banner.textContent = activeOrders.length;

  const grid = document.getElementById("cook-grid");
  if (!grid) return;

  if (activeOrders.length === 0) {
    grid.innerHTML = `
      <div class="registered-orders-box" style="grid-column:1/-1;text-align:center;padding:3rem;">
        <h3>No hay comandas pendientes en cocina</h3>
        <p class="sub-text">Cuando el cajero cobre una orden, aparecerá aquí automáticamente.</p>
      </div>`;
    return;
  }

  grid.innerHTML = activeOrders.map((order) => `
    <div class="cook-ticket">
      <div class="cook-ticket-header">
        <div>
          <span class="order-folio" style="font-size:1.1rem;">${order.id}</span>
          <div style="font-size:0.82rem;color:var(--text-muted);">${order.customer} · ${order.type} (${order.createdAt})</div>
        </div>
        ${getStatusBadge(order.status)}
      </div>
      <div class="cook-dish-list">
        ${order.items.map((item) => `
          <div class="cook-dish-item">
            <div>${item.qty}x ${item.name}</div>
            ${item.note ? `<div style="font-size:0.78rem;color:#b45309;margin-top:2px;">Nota: ${item.note}</div>` : ""}
          </div>
        `).join("")}
      </div>
      ${order.status === "pendiente"
        ? `<button class="btn-start-cook" onclick="startCooking('${order.id}')">🔥 Comenzar Preparación</button>`
        : `<button class="btn-finish-cook" onclick="finishCooking('${order.id}')">✓ Notificar Orden Terminada</button>`
      }
    </div>
  `).join("");
}

function renderInventory() {
  const lowStockItems = products.filter((p) => p.stock <= p.minStock);
  const badgeInv = document.getElementById("badge-inv-count");
  if (badgeInv) badgeInv.textContent = lowStockItems.length;

  const lowBanner = document.getElementById("low-stock-count");
  if (lowBanner) lowBanner.textContent = lowStockItems.length;

  const tbody = document.getElementById("inventory-tbody");
  if (!tbody) return;

  tbody.innerHTML = products.map((p) => {
    const isLow = p.stock <= p.minStock;
    return `
      <tr>
        <td><strong>#${p.id}</strong></td>
        <td><strong>${p.name}</strong></td>
        <td style="text-transform:capitalize;">${p.category}</td>
        <td>${p.minStock} pzas</td>
        <td><strong>${p.stock} pzas</strong></td>
        <td>
          ${isLow
            ? `<span class="status-pill status-pendiente">Stock Bajo</span>`
            : `<span class="status-pill status-terminada">Disponible</span>`}
        </td>
        <td>
          <div class="stock-controls">
            <input type="number" class="stock-input" id="stock-input-${p.id}" min="0" value="${p.stock}" />
            <button class="btn-secondary-warm" style="padding:0.35rem 0.7rem;font-size:0.78rem;" onclick="updateProductStock(${p.id})">
              Actualizar
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function setFilterToday() {
  const today = getTodayDateISO();
  document.getElementById("filter-date-start").value = today;
  document.getElementById("filter-date-end").value = today;
  renderHistory();
}

function clearDateFilters() {
  document.getElementById("filter-date-start").value = "";
  document.getElementById("filter-date-end").value = "";
  renderHistory();
}

function renderHistory() {
  const today = getTodayDateISO();
  const startInput = document.getElementById("filter-date-start");
  const endInput = document.getElementById("filter-date-end");
  if (!startInput || !endInput) return;

  const startDate = startInput.value;
  const endDate = endInput.value;

  // Ventas totales históricas y ventas del día (Hoy)
  const totalAllSales = orders.reduce((acc, o) => acc + o.total, 0);
  const todaySales = orders
    .filter((o) => (o.date || today) === today)
    .reduce((acc, o) => acc + o.total, 0);

  // Filtrado por periodo seleccionado
  const filteredOrders = orders.filter((o) => {
    const d = o.date || today;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  });

  const periodSales = filteredOrders.reduce((acc, o) => acc + o.total, 0);
  const deliveredInPeriod = filteredOrders.filter((o) => o.status === "entregada").length;

  document.getElementById("kpi-total-all").textContent = formatMoney(totalAllSales);
  document.getElementById("kpi-today-sales").textContent = formatMoney(todaySales);
  document.getElementById("kpi-period-sales").textContent = formatMoney(periodSales);
  document.getElementById("kpi-delivered").textContent = deliveredInPeriod;

  const tbody = document.getElementById("history-tbody");
  if (filteredOrders.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:1.5rem;">No hay ventas registradas en el periodo seleccionado.</td></tr>`;
    return;
  }

  tbody.innerHTML = filteredOrders.map((order) => `
    <tr>
      <td><strong>${order.id}</strong></td>
      <td>${order.date || today} · ${order.createdAt}</td>
      <td>${order.customer} (${order.type})</td>
      <td>${order.items.map((i) => `${i.qty}x ${i.name}`).join(", ")}</td>
      <td>${order.paymentMethod}</td>
      <td><strong>${formatMoney(order.total)}</strong></td>
      <td>${getStatusBadge(order.status)}</td>
      <td>
        <button class="btn-secondary-warm" style="padding:0.3rem 0.65rem;font-size:0.76rem;" onclick="openTicketsModal('${order.id}')">Tickets</button>
      </td>
    </tr>
  `).join("");
}

function exportCSV() {
  const headers = ["Folio", "Fecha", "Hora", "Cliente", "Modalidad", "Total", "MetodoPago", "Estado"];
  const rows = orders.map((o) => [
    o.id, o.date || getTodayDateISO(), o.createdAt, `"${o.customer}"`, `"${o.type}"`, o.total.toFixed(2), o.paymentMethod, o.status
  ]);

  const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", "historial_ventas_hamburguesas.csv");
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("Historial descargado en formato CSV.");
}

function renderAll() {
  if (!currentUser) return;
  if (currentUser.rol === "cajero") {
    renderProducts();
    renderCart();
    renderCashierOrders();
    renderHistory();
  } else {
    renderCookStation();
    renderInventory();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const savedUser = sessionStorage.getItem("hamburguesas_user");
  if (savedUser) {
    startSession(JSON.parse(savedUser));
  }
});