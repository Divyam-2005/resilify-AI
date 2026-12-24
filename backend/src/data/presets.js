/**
 * Resilify AI - Crash Log Presets & Deterministic Demo Mode Scenarios
 * Provides 3 realistic production backend failure traces plus complete
 * 4-stage demo payloads for reliable offline testing of SSE + sandbox execution.
 */
'use strict';

const INCIDENT_PRESETS = [
  {
    id: 'null-pointer',
    label: 'Null Pointer Dereference (Billing Charge)',
    category: 'Null Pointer',
    serviceName: 'payment-service',
    severity: 'CRITICAL',
    summary: 'Cannot read customerId from undefined subscription payload during invoice charge.',
    log: `[2026-12-24T18:42:11.304Z] ERROR [payment-service] Invoice charge failed for orderId=ord_9f21a
TypeError: Cannot read properties of undefined (reading 'customerId')
    at PaymentService.chargeInvoice (/app/src/services/paymentService.js:84:31)
    at async BillingController.capturePayment (/app/src/controllers/billingController.js:47:20)
    at async /app/src/middleware/asyncHandler.js:12:5
    at Layer.handle [as handle_request] (/app/node_modules/express/lib/router/layer.js:95:5)
Context: { invoiceId: "inv_88312", subscription: undefined, retryAttempt: 3 }`,
  },
  {
    id: 'db-pool-exhaustion',
    label: 'MongoDB Connection Pool Exhaustion',
    category: 'DB Pool Exhaustion',
    serviceName: 'order-service',
    severity: 'CRITICAL',
    summary: 'MongoDB connection pool saturated under checkout spike causing ETIMEDOUT failures.',
    log: `[2026-12-24T18:45:02.891Z] FATAL [order-service] Checkout query aborted after 5002ms wait
MongooseServerSelectionError: connection pool for cluster0-shard-00-01.mongodb.net:27017 was cleared: connect ETIMEDOUT (maxPoolSize=10, waitQueueSize=142, waitQueueTimeoutMS=5000)
    at OrderRepository.findPendingOrders (/app/src/repositories/orderRepository.js:42:19)
    at async OrderService.reconcileBatch (/app/src/services/orderService.js:109:24)
    at async Timeout._onTimeout (/app/src/jobs/reconciliationWorker.js:28:7)
Metrics: { activeConnections: 10, maxPoolSize: 10, queuedRequests: 142, openCursors: 38 }`,
  },
  {
    id: 'async-race-condition',
    label: 'Async Race Condition (Inventory Double-Decrement)',
    category: 'Async Race Condition',
    serviceName: 'inventory-service',
    severity: 'HIGH',
    summary: 'Concurrent reserveStock calls read stale quantity before atomic update, causing negative stock.',
    log: `[2026-12-24T18:49:19.118Z] ERROR [inventory-service] UnhandledPromiseRejectionWarning: ConcurrencyError: Optimistic lock version mismatch for sku=SKU-9482 (expected v14, actual v15; available=-1)
    at InventoryService.reserveStock (/app/src/services/inventoryService.js:118:13)
    at async Promise.all (index 1)
    at async CheckoutOrchestrator.commitCart (/app/src/services/checkoutOrchestrator.js:76:9)
    at /app/src/routes/checkoutRoutes.js:34:18
Trace: { sku: "SKU-9482", concurrentRequests: 4, initialStock: 1, finalStock: -1 }`,
  },
];

const DEMO_SCENARIOS = {
  'null-pointer': {
    parsedData: {
      errorType: 'UNHANDLED_EXCEPTION',
      severity: 'CRITICAL',
      filePath: '/app/src/services/paymentService.js',
      lineNumber: 84,
      summary: "TypeError: Cannot read properties of undefined (reading 'customerId') in PaymentService.chargeInvoice",
    },
    rcaResult: {
      rootCause:
        'PaymentService.chargeInvoice dereferences invoice.subscription.customerId without verifying that invoice.subscription exists. One-time invoices or cancelled subscriptions omit the subscription object, throwing an unhandled TypeError on line 84.',
      affectedFunction: 'PaymentService.chargeInvoice',
      confidenceScore: 96,
      fixHint: 'Guard invoice and invoice.subscription with optional chaining and validate customerId before calling the payment gateway.',
    },
    patchResult: {
      originalCode: `async function chargeInvoice(invoice, gateway) {
  const customerId = invoice.subscription.customerId;
  const amountCents = invoice.totalCents;
  return gateway.charge({ customerId, amountCents, invoiceId: invoice.id });
}`,
      proposedPatch: `async function chargeInvoice(invoice, gateway) {
  if (!invoice || typeof invoice !== 'object') {
    throw new Error('INVALID_INVOICE: invoice payload is required');
  }

  const customerId = invoice.subscription?.customerId ?? invoice.customerId ?? null;
  if (!customerId) {
    throw new Error(\`MISSING_CUSTOMER_ID: invoice \${invoice.id || 'unknown'} has no customerId\`);
  }

  const amountCents = Number(invoice.totalCents);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new Error('INVALID_AMOUNT: invoice totalCents must be a positive number');
  }

  return gateway.charge({ customerId, amountCents, invoiceId: invoice.id });
}`,
      verificationCommands: ['sandbox:verify', 'node --check'],
    },
  },
  'db-pool-exhaustion': {
    parsedData: {
      errorType: 'DATABASE_TIMEOUT',
      severity: 'CRITICAL',
      filePath: '/app/src/repositories/orderRepository.js',
      lineNumber: 42,
      summary: 'MongoDB connection pool exhausted (maxPoolSize=10, 142 queued) in OrderRepository.findPendingOrders',
    },
    rcaResult: {
      rootCause:
        'OrderRepository.findPendingOrders issues unindexed full-collection queries without maxTimeMS or cursor limits while the reconciliation worker fires overlapping batches, pinning all 10 pooled connections until waitQueueTimeoutMS expires.',
      affectedFunction: 'OrderRepository.findPendingOrders',
      confidenceScore: 94,
      fixHint: 'Bound batch queries with lean(), limit(), and maxTimeMS, increase maxPoolSize, and prevent overlapping reconciliation ticks.',
    },
    patchResult: {
      originalCode: `async function findPendingOrders(OrderModel) {
  const cursor = OrderModel.find({ status: 'PENDING' }).cursor();
  const orders = [];
  for await (const doc of cursor) {
    orders.push(doc);
  }
  return orders;
}`,
      proposedPatch: `async function findPendingOrders(OrderModel, { batchSize = 50, maxTimeMs = 3000 } = {}) {
  const safeLimit = Math.min(Math.max(1, Number(batchSize) || 50), 200);
  return OrderModel.find({ status: 'PENDING' })
    .sort({ createdAt: 1 })
    .limit(safeLimit)
    .maxTimeMS(maxTimeMs)
    .lean()
    .exec();
}`,
      verificationCommands: ['sandbox:verify', 'node --check'],
    },
  },
  'async-race-condition': {
    parsedData: {
      errorType: 'UNHANDLED_EXCEPTION',
      severity: 'HIGH',
      filePath: '/app/src/services/inventoryService.js',
      lineNumber: 118,
      summary: 'Concurrent read-modify-write race in InventoryService.reserveStock causing negative stock & version mismatch',
    },
    rcaResult: {
      rootCause:
        'InventoryService.reserveStock reads the stock document into memory, checks quantity in JS, and performs a non-atomic save(). Under concurrent Promise.all checkout requests, multiple requests pass the check simultaneously and decrement stock below zero.',
      affectedFunction: 'InventoryService.reserveStock',
      confidenceScore: 95,
      fixHint: 'Replace read-check-save with a single atomic findOneAndUpdate predicate ({ sku, available: { $gte: qty } }, { $inc: { available: -qty, version: 1 } }).',
    },
    patchResult: {
      originalCode: `async function reserveStock(InventoryModel, sku, qty) {
  const item = await InventoryModel.findOne({ sku });
  if (!item || item.available < qty) {
    throw new Error('OUT_OF_STOCK');
  }
  item.available -= qty;
  item.version += 1;
  return item.save();
}`,
      proposedPatch: `async function reserveStock(InventoryModel, sku, qty) {
  const requestedQty = Number(qty);
  if (!sku || !Number.isInteger(requestedQty) || requestedQty <= 0) {
    throw new Error('INVALID_RESERVATION_INPUT');
  }

  const updated = await InventoryModel.findOneAndUpdate(
    { sku, available: { $gte: requestedQty } },
    { $inc: { available: -requestedQty, version: 1 } },
    { new: true }
  );

  if (!updated) {
    throw new Error(\`INSUFFICIENT_STOCK: unable to atomically reserve \${requestedQty} of \${sku}\`);
  }

  return updated;
}`,
      verificationCommands: ['sandbox:verify', 'node --check'],
    },
  },
};

/**
 * Matches a raw log against one of the 3 curated demo scenarios,
 * or synthesizes a clean demo scenario for custom logs.
 */
const resolveDemoScenario = (rawLog = '', serviceName = 'backend-service') => {
  const lower = String(rawLog).toLowerCase();

  if (lower.includes('customerid') || lower.includes('cannot read properties of undefined') || lower.includes('paymentservice')) {
    return { key: 'null-pointer', ...DEMO_SCENARIOS['null-pointer'] };
  }
  if (lower.includes('pool') || lower.includes('etimedout') || lower.includes('mongooseserverselectionerror') || lower.includes('orderrepository')) {
    return { key: 'db-pool-exhaustion', ...DEMO_SCENARIOS['db-pool-exhaustion'] };
  }
  if (lower.includes('concurrencyerror') || lower.includes('reservestock') || lower.includes('optimistic lock') || lower.includes('race')) {
    return { key: 'async-race-condition', ...DEMO_SCENARIOS['async-race-condition'] };
  }

  return {
    key: 'generic-demo',
    parsedData: {
      errorType: 'UNHANDLED_EXCEPTION',
      severity: 'HIGH',
      filePath: `/app/src/services/${serviceName}.js`,
      lineNumber: 42,
      summary: `Simulated demo diagnostic for ${serviceName} failure trace`,
    },
    rcaResult: {
      rootCause: `Unhandled runtime failure detected in ${serviceName}. Input payload lacked defensive boundary validation before async execution.`,
      affectedFunction: `${serviceName}.handleRequest`,
      confidenceScore: 91,
      fixHint: 'Validate incoming inputs explicitly and wrap async execution in a structured error boundary.',
    },
    patchResult: {
      originalCode: `async function handleRequest(payload, executor) {
  return executor.run(payload.data.id);
}`,
      proposedPatch: `async function handleRequest(payload, executor) {
  const id = payload?.data?.id;
  if (!id || typeof id !== 'string') {
    throw new Error('INVALID_PAYLOAD: payload.data.id must be a non-empty string');
  }
  return executor.run(id);
}`,
      verificationCommands: ['sandbox:verify', 'node --check'],
    },
  };
};

module.exports = {
  INCIDENT_PRESETS,
  DEMO_SCENARIOS,
  resolveDemoScenario,
};
