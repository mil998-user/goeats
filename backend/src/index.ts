import dotenv from "dotenv";
dotenv.config({ override: true });

import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import { env } from "./config/env";
import { corsOptions } from "./config/cors";
import { errorHandler } from "./middlewares/errorHandler";
import { prisma } from "./config/database";
import { setupSocket } from "./config/socket";
import { startDispatchWatcher } from "./modules/delivery/dispatch";
import { startAcceptanceWatcher } from "./modules/orders/acceptanceWatcher";
import { startStaleOrdersWatcher } from "./modules/orders/staleOrders";
import { startPrintWatcher } from "./modules/printing/printWatcher";
import { startPlusWatcher } from "./utils/plus";
import { startPlanWatcher } from "./modules/restaurant-plan/restaurantPlan.service";
import { startPaymentWatcher } from "./modules/payments/payments.service";
import { startEndingNotices } from "./modules/promotions/promotions.service";
import { startInvoiceQueue } from "./modules/billing/invoiceQueue";
import { startPushNotices } from "./modules/push/notices.service";
import { startRatingReminder } from "./modules/ratings/ratingReminder";

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
}
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: corsOptions,
});

// Middlewares
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  // La API solo entrega datos: no se puede meter en marcos, ni pide camara, micro o ubicacion
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  // En produccion (HTTPS) el navegador recuerda usar siempre HTTPS durante un año
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(cors(corsOptions));

// Public routes take small bodies; bigger limits below only where pictures are uploaded
const PUBLIC_FORM_ROUTES = [
  "/api/support",
  "/api/auth/login",
  "/api/auth/social-login",
  "/api/auth/register-owner",
  "/api/auth/register-customer",
  "/api/auth/register-driver",
];
app.use(PUBLIC_FORM_ROUTES, express.json({ limit: "100kb" }));
app.use("/api/restaurants/public", express.json({ limit: "10mb" })); // Carries the transfer receipt
// Only these routes carry pictures (logo, portada, QR de banco, foto del plato, comprobante)
app.use(["/api/restaurants", "/api/menu", "/api/saas/purchase", "/api/restaurant-plan/transfer"], express.json({ limit: "25mb" }));
// Everything else is plain data: a small limit keeps huge requests from tiring the server
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

// Socket.io connection handling
setupSocket(io);
// Warns the administrator when a ready delivery waits longer than the configured time
startDispatchWatcher(io);
// Warns and cancels the orders that the register never answers
startAcceptanceWatcher(io);
// Cancels accepted online orders never finished and reminds tables left open
startStaleOrdersWatcher(io);
// Restaurants with printed tickets: asks whether the orders are ready
startPrintWatcher(io);
// Switches off the Plus plans whose time is over
startPlusWatcher();
// Asks PayPhone again for the payments left without an answer
startPaymentWatcher(io);
// Warns and suspends the restaurants whose subscription is over
startPlanWatcher(io);
// Tells owners and Plus members, by e-mail, what ends in 3 days
startEndingNotices();
// Asks the customer to rate some minutes after the delivery
startRatingReminder(io);
// Notices to the phones, also with GoEats closed
startPushNotices();

// Sends to the SRI the invoices that are waiting
startInvoiceQueue(io);

// Share socket io instance with routers/controllers
app.set("io", io);

// Health check route
app.get("/health", async (req, res) => {
  try {
    // Check database connection
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      success: true,
      message: "GoEats API is running and database is connected successfully!",
      environment: env.NODE_ENV,
      timestamp: new Date(),
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Database connection failed",
      error: error.message,
    });
  }
});

import authRouter from "./modules/auth/auth.routes";
import restaurantsRouter from "./modules/restaurants/restaurants.routes";
import branchesRouter from "./modules/branches/branches.routes";
import tablesRouter from "./modules/tables/tables.routes";
import menuRouter from "./modules/menu/menu.routes";
import ordersRouter from "./modules/orders/orders.routes";
import customerOrdersRouter from "./modules/orders/customer.routes";
import kitchenRouter from "./modules/kitchen/kitchen.routes";
import cashRouter from "./modules/cash/cash.routes";
import salesRouter from "./modules/sales/sales.routes";
import clientsRouter from "./modules/clients/clients.routes";
import inventoryRouter from "./modules/inventory/inventory.routes";
import purchasesRouter from "./modules/purchases/purchases.routes";
import reportsRouter from "./modules/reports/reports.routes";
import deliveryRouter from "./modules/delivery/delivery.routes";
import paymentsRouter from "./modules/payments/payments.routes";
import promotionsRouter from "./modules/promotions/promotions.routes";
import saasRouter from "./modules/saas/saas.routes";
import saasCategoriesRouter from "./modules/saas-categories/saas-categories.routes";
import notificationsRouter from "./modules/notifications/notification.routes";
import supportRouter from "./modules/support/support.routes";
import ratingsRouter from "./modules/ratings/ratings.routes";
import printingRouter from "./modules/printing/printing.routes";
import billingRouter from "./modules/billing/billing.routes";
import reservationsRouter from "./modules/reservations/reservations.routes";
import devicesRouter from "./modules/devices/devices.routes";
import pushRouter from "./modules/push/push.routes";
import appRouter from "./modules/app/app.routes";
import restaurantPlanRouter from "./modules/restaurant-plan/restaurantPlan.routes";
import siteRouter from "./modules/site/site.routes";

// API routes
app.use("/api/auth", authRouter);
app.use("/api/restaurants", restaurantsRouter);
app.use("/api/branches", branchesRouter);
app.use("/api/tables", tablesRouter);
app.use("/api/menu", menuRouter);
app.use("/api/orders/customer", customerOrdersRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/kitchen", kitchenRouter);
app.use("/api/cash", cashRouter);
app.use("/api/sales", salesRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/promotions", promotionsRouter);
app.use("/api/clients", clientsRouter);
app.use("/api/inventory", inventoryRouter);
app.use("/api/purchases", purchasesRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/delivery", deliveryRouter);
app.use("/api/saas", saasRouter);
app.use("/api/saas-categories", saasCategoriesRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/support", supportRouter);
app.use("/api/ratings", ratingsRouter);
app.use("/api/reservations", reservationsRouter);
app.use("/api/billing", billingRouter);
app.use("/api/printing", printingRouter);
app.use("/api/devices", devicesRouter);
app.use("/api/push", pushRouter);
app.use("/api/app", appRouter);
app.use("/api/site", siteRouter);
app.use("/api/restaurant-plan", restaurantPlanRouter);


// Global Error Handler
app.use(errorHandler);

// Start server
server.listen(env.PORT, () => {
  console.log(`=============================================`);
  console.log(` GoEats SaaS Backend running on port ${env.PORT}`);
  console.log(` Environment: ${env.NODE_ENV}`);
  console.log(`=============================================`);
});
