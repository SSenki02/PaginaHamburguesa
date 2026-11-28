<?php
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$host = "localhost";
$db   = "hamburguesas_db";
$user = "root";
$pass = "";

try {
    $pdo = new PDO("mysql:host=$host;dbname=$db;charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(["error" => "Error de conexión: " . $e->getMessage()]);
    exit;
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// 1. INICIO DE SESIÓN
if ($action === 'login' && $method === 'POST') {
    $data = json_decode(file_get_contents("php://input"), true);
    $stmt = $pdo->prepare("SELECT id, usuario, nombre, rol FROM usuarios WHERE usuario = ? AND password = ?");
    $stmt->execute([$data['usuario'] ?? '', $data['password'] ?? '']);
    $userRow = $stmt->fetch();

    if ($userRow) {
        echo json_encode(["success" => true, "user" => $userRow]);
    } else {
        http_response_code(401);
        echo json_encode(["success" => false, "error" => "Usuario o contraseña incorrectos"]);
    }
    exit;
}

// 2. OBTENER PRODUCTOS E INVENTARIO
if ($action === 'products' && $method === 'GET') {
    $stmt = $pdo->query("SELECT id, nombre AS name, categoria AS category, precio AS price, stock, stock_minimo AS minStock, descripcion AS `desc` FROM productos ORDER BY id ASC");
    $rows = $stmt->fetchAll();
    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['price'] = (float)$r['price'];
        $r['stock'] = (int)$r['stock'];
        $r['minStock'] = (int)$r['minStock'];
    }
    echo json_encode($rows);
    exit;
}

// 3. AGREGAR NUEVO PRODUCTO AL CATÁLOGO (ADMINISTRADOR / CAJERO)
if ($action === 'products' && $method === 'POST') {
    $data = json_decode(file_get_contents("php://input"), true);
    $stmt = $pdo->prepare("
        INSERT INTO productos (nombre, categoria, precio, stock, stock_minimo, descripcion)
        VALUES (?, ?, ?, ?, ?, ?)
    ");
    $stmt->execute([
        $data['name'],
        $data['category'],
        $data['price'],
        $data['stock'] ?? 20,
        $data['minStock'] ?? 5,
        $data['desc'] ?? ''
    ]);
    echo json_encode(["success" => true, "id" => (int)$pdo->lastInsertId()]);
    exit;
}

// 4. ACTUALIZAR STOCK EN INVENTARIO (COCINERO)
if ($action === 'stock' && $method === 'PUT') {
    $data = json_decode(file_get_contents("php://input"), true);
    $stmt = $pdo->prepare("UPDATE productos SET stock = ? WHERE id = ?");
    $stmt->execute([(int)$data['stock'], (int)$data['id']]);
    echo json_encode(["success" => true]);
    exit;
}

// 5. OBTENER ÓRDENES CON FECHA COMPLETA
if ($method === 'GET') {
    $stmt = $pdo->query("SELECT * FROM ordenes ORDER BY id DESC");
    $ordenesRaw = $stmt->fetchAll();
    $stmtDetalle = $pdo->prepare("SELECT producto_id AS id, nombre_producto AS name, precio_unitario AS price, cantidad AS qty, nota AS note FROM detalle_orden WHERE orden_id = ?");

    $resultado = [];
    foreach ($ordenesRaw as $ord) {
        $stmtDetalle->execute([$ord['id']]);
        $items = $stmtDetalle->fetchAll();
        foreach ($items as &$it) {
            $it['id'] = (int)$it['id'];
            $it['price'] = (float)$it['price'];
            $it['qty'] = (int)$it['qty'];
        }

        $resultado[] = [
            "dbId"          => (int)$ord['id'],
            "id"            => $ord['folio'],
            "customer"      => $ord['cliente'],
            "type"          => $ord['modalidad'],
            "items"         => $items,
            "subtotal"      => (float)$ord['subtotal'],
            "tax"           => (float)$ord['iva'],
            "total"         => (float)$ord['total'],
            "paymentMethod" => $ord['metodo_pago'],
            "cashReceived"  => (float)$ord['monto_recibido'],
            "change"        => (float)$ord['cambio'],
            "status"        => $ord['estado'],
            "date"          => $ord['fecha_venta'],
            "createdAt"     => date("H:i", strtotime($ord['hora_registro'])),
            "deliveredAt"   => $ord['hora_entrega'] ? date("H:i", strtotime($ord['hora_entrega'])) : null
        ];
    }

    echo json_encode($resultado);
    exit;
}

// 6. REGISTRAR VENTA CON FECHA Y DESCONTAR INVENTARIO
if ($method === 'POST') {
    $data = json_decode(file_get_contents("php://input"), true);
    $fechaVenta = $data['date'] ?? date("Y-m-d");

    try {
        $pdo->beginTransaction();

        $stmt = $pdo->prepare("
            INSERT INTO ordenes (folio, cliente, modalidad, subtotal, iva, total, metodo_pago, monto_recibido, cambio, estado, fecha_venta)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?)
        ");
        $stmt->execute([
            $data['id'],
            $data['customer'],
            $data['type'],
            $data['subtotal'],
            $data['tax'],
            $data['total'],
            $data['paymentMethod'],
            $data['cashReceived'],
            $data['change'],
            $fechaVenta
        ]);

        $ordenDbId = $pdo->lastInsertId();

        $stmtItem = $pdo->prepare("
            INSERT INTO detalle_orden (orden_id, producto_id, nombre_producto, cantidad, precio_unitario, nota)
            VALUES (?, ?, ?, ?, ?, ?)
        ");
        $stmtStock = $pdo->prepare("UPDATE productos SET stock = GREATEST(0, stock - ?) WHERE id = ?");

        foreach ($data['items'] as $item) {
            $stmtItem->execute([
                $ordenDbId,
                $item['id'],
                $item['name'],
                $item['qty'],
                $item['price'],
                $item['note'] ?? ''
            ]);
            $stmtStock->execute([$item['qty'], $item['id']]);
        }

        $pdo->commit();
        echo json_encode(["success" => true, "dbId" => $ordenDbId]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode(["error" => "No se pudo guardar la orden: " . $e->getMessage()]);
    }
    exit;
}

// 7. ACTUALIZAR ESTADO DE LA ORDEN
if ($method === 'PUT') {
    $data = json_decode(file_get_contents("php://input"), true);
    $folio = $data['id'];
    $nuevoEstado = $data['status'];

    if ($nuevoEstado === 'entregada') {
        $stmt = $pdo->prepare("UPDATE ordenes SET estado = ?, hora_entrega = NOW() WHERE folio = ?");
        $stmt->execute([$nuevoEstado, $folio]);
    } else {
        $stmt = $pdo->prepare("UPDATE ordenes SET estado = ? WHERE folio = ?");
        $stmt->execute([$nuevoEstado, $folio]);
    }

    echo json_encode(["success" => true]);
    exit;
}