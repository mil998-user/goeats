import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/database";
import { parseAmount, roundMoney } from "../../utils/validation";
import { lockRestaurant } from "../sales/closeOrder";
import { findOpenSession } from "./cashSession";

// CASH REGISTERS

export async function getCashRegisters(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const registers = await prisma.cashRegister.findMany({
      where: { restaurantId },
      include: {
        sessions: {
          where: { status: "OPEN" },
          include: {
            user: { select: { id: true, name: true, role: true } },
          },
        },
        assignedUser: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    // Cash left by drivers while every register was closed: it enters the next one opened
    const pending = await prisma.income.aggregate({ where: { restaurantId, cashSessionId: null }, _count: true, _sum: { amount: true } });

    return res.status(200).json({
      success: true,
      registers,
      pendingIncomes: { count: pending._count, total: roundMoney(pending._sum.amount ?? 0) },
    });
  } catch (error) {
    next(error);
  }
}

export async function createCashRegister(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { name, assignedUserId } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: "Cash register name is required" });
    }

    const register = await prisma.cashRegister.create({
      data: {
        name,
        restaurantId,
        assignedUserId: assignedUserId ? parseInt(assignedUserId, 10) : null,
      },
      include: {
        assignedUser: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    return res.status(201).json({ success: true, message: "Cash register created successfully", register });
  } catch (error) {
    next(error);
  }
}

export async function updateCashRegister(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name, isActive, assignedUserId } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const register = await prisma.cashRegister.findFirst({ where: { id, restaurantId } });
    if (!register) {
      return res.status(404).json({ success: false, message: "Cash register not found" });
    }

    const updatedRegister = await prisma.cashRegister.update({
      where: { id },
      data: {
        name,
        isActive,
        assignedUserId: assignedUserId !== undefined ? (assignedUserId ? parseInt(assignedUserId, 10) : null) : undefined,
      },
      include: {
        assignedUser: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    return res.status(200).json({ success: true, message: "Cash register updated successfully", register: updatedRegister });
  } catch (error) {
    next(error);
  }
}

export async function deleteCashRegister(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const register = await prisma.cashRegister.findFirst({ where: { id, restaurantId } });
    if (!register) {
      return res.status(404).json({ success: false, message: "Cash register not found" });
    }

    await prisma.cashRegister.delete({ where: { id } });

    return res.status(200).json({ success: true, message: "Cash register deleted successfully" });
  } catch (error) {
    next(error);
  }
}

// CASH SESSIONS (OPEN / CLOSE)

export async function getActiveSession(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }

    // 1. If this user is assigned to a specific cash register, check if that register has an open session
    let session = null;
    const assignedRegister = await prisma.cashRegister.findFirst({
      where: { restaurantId, assignedUserId: userId, isActive: true },
    });

    if (assignedRegister) {
      session = await prisma.cashSession.findFirst({
        where: { status: "OPEN", cashRegisterId: assignedRegister.id },
        include: {
          cashRegister: true,
          user: { select: { id: true, name: true, role: true } },
        },
      });
    }

    // 2. If no assigned session found, check for ANY open session in this restaurant (e.g. opened by Admin/Owner)
    if (!session) {
      session = await prisma.cashSession.findFirst({
        where: {
          status: "OPEN",
          cashRegister: { restaurantId },
        },
        orderBy: { openTime: "desc" },
        include: {
          cashRegister: true,
          user: { select: { id: true, name: true, role: true } },
        },
      });
    }

    if (!session) {
      return res.status(200).json({ success: true, session: null, message: "No active cash session found" });
    }

    return res.status(200).json({ success: true, session });
  } catch (error) {
    next(error);
  }
}

export async function openCashSession(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;
    const { cashRegisterId, openAmount } = req.body;

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }
    if (!cashRegisterId || openAmount === undefined) {
      return res.status(400).json({ success: false, message: "cashRegisterId and openAmount are required" });
    }

    const parsedRegisterId = parseInt(cashRegisterId, 10);
    const parsedOpenAmount = parseAmount(openAmount, { allowZero: true });
    if (parsedOpenAmount === null) {
      return res.status(400).json({ success: false, message: "openAmount must be a valid amount" });
    }

    // Verify register belongs to restaurant
    const register = await prisma.cashRegister.findFirst({
      where: { id: parsedRegisterId, restaurantId },
    });
    if (!register) {
      return res.status(404).json({ success: false, message: "Cash register not found" });
    }

    // One open session per register, even with two clicks at the same time: they go one at a time
    const opened = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const already = await tx.cashSession.findFirst({ where: { cashRegisterId: parsedRegisterId, status: "OPEN" }, select: { id: true } });
      if (already) return null;
      const created = await tx.cashSession.create({ data: { cashRegisterId: parsedRegisterId, userId, openAmount: parsedOpenAmount, status: "OPEN" }, select: { id: true } });
      await tx.income.updateMany({ where: { restaurantId, cashSessionId: null }, data: { cashSessionId: created.id } });
      return created;
    });

    // Check if the register already has an open session (e.g. opened by Admin/Owner)
    const existingRegisterSession = opened ? null : await prisma.cashSession.findFirst({
      where: { cashRegisterId: parsedRegisterId, status: "OPEN" },
      include: {
        cashRegister: true,
        user: { select: { id: true, name: true, role: true } },
      },
    });

    if (existingRegisterSession) {
      // Return existing session directly as it's already open and linked
      return res.status(200).json({
        success: true,
        message: `La caja registradora ya se encuentra abierta por ${existingRegisterSession.user.name}. Vinculada exitosamente.`,
        session: existingRegisterSession,
      });
    }

    const session = await prisma.cashSession.findUniqueOrThrow({
      where: { id: opened!.id },
      include: {
        cashRegister: true,
        user: { select: { id: true, name: true, role: true } },
      },
    });

    // Notify clients via socket
    const io = req.app.get("io");
    if (io && restaurantId) {
      io.to(`restaurant-${restaurantId}`).emit("cash-session-changed", {
        action: "OPENED",
        session,
      });
    }

    return res.status(201).json({ success: true, message: "Sesión de caja abierta con éxito", session });
  } catch (error) {
    next(error);
  }
}

export async function closeCashSession(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;
    const { closeAmount, sessionId } = req.body; // Real cash in box reported by cashier

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }
    if (closeAmount === undefined) {
      return res.status(400).json({ success: false, message: "closeAmount is required" });
    }

    const parsedCloseAmount = parseAmount(closeAmount, { allowZero: true });
    if (parsedCloseAmount === null) {
      return res.status(400).json({ success: false, message: "closeAmount must be a valid amount" });
    }

    // The cashier closes their own session; the owner can close any of the restaurant
    const ownOnly = req.user?.role === "CAJERO";
    const sessionWhere = {
      id: sessionId ? parseInt(sessionId, 10) : undefined,
      status: "OPEN",
      cashRegister: { restaurantId },
      ...(ownOnly ? { userId } : {}),
    };
    const mine = !sessionId && !ownOnly ? await prisma.cashSession.findFirst({ where: { ...sessionWhere, userId }, select: { id: true } }) : null;

    // Orders still to charge are not lost, but the cashier should know before closing
    if (req.body?.force !== true) {
      const unpaid = await prisma.order.count({
        where: {
          restaurantId,
          status: { notIn: ["CANCELLED", "DELIVERED"] },
          type: { in: ["DINE_IN", "TAKEOUT"] },
          sale: null,
          paymentStatus: { not: "APPROVED" },
          payphoneTransactionId: null,
        },
      });
      if (unpaid > 0) {
        return res.status(409).json({
          success: false,
          openOrders: unpaid,
          message: `Hay ${unpaid} pedido${unpaid === 1 ? "" : "s"} de mesa o para llevar sin cobrar. ¿Cerrar la caja igual?`,
        });
      }
    }

    // Charges and driver payments wait for this lock: nothing enters the register while it is being closed
    const closed = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const session = await tx.cashSession.findFirst({
        where: mine ? { id: mine.id, status: "OPEN" } : sessionWhere,
        orderBy: { openTime: "desc" },
        include: {
          sales: { include: { order: { select: { tipAmount: true } } } },
          expenses: true,
          incomes: true,
        },
      });
      if (!session) return null;

      // Only the cash part of each sale is in the drawer
      const cashSales = roundMoney(session.sales.reduce((sum, s) => sum + s.paymentCash, 0));
      const expenses = roundMoney(session.expenses.reduce((sum, e) => sum + e.amount, 0));
      const incomes = roundMoney(session.incomes.reduce((sum, i) => sum + i.amount, 0));
      // There are no tips since 22 Dec, but a session opened before may still hold some in the drawer
      const cashTips = roundMoney(session.sales.filter((s) => s.paymentMethod === "01").reduce((sum, s) => sum + (s.order?.tipAmount ?? 0), 0));
      const systemAmount = roundMoney(session.openAmount + cashSales + cashTips - expenses + incomes);

      const updated = await tx.cashSession.update({
        where: { id: session.id },
        data: { closeTime: new Date(), closeAmount: parsedCloseAmount, systemAmount, status: "CLOSED" },
        include: {
          cashRegister: true,
          user: { select: { id: true, name: true, role: true } },
        },
      });
      return { session: updated, cashSales, cashTips, expenses, incomes, systemAmount };
    });

    if (!closed) {
      return res.status(404).json({ success: false, message: "No active cash session found to close" });
    }
    const { session, systemAmount } = closed;

    // Notify clients via socket
    const io = req.app.get("io");
    if (io && restaurantId) {
      io.to(`restaurant-${restaurantId}`).emit("cash-session-changed", {
        action: "CLOSED",
        sessionId: session.id,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cash session closed successfully",
      session,
      summary: {
        openAmount: session.openAmount,
        cashSales: closed.cashSales,
        cashTips: closed.cashTips,
        expenses: closed.expenses,
        incomes: closed.incomes,
        expectedSystemAmount: systemAmount,
        realReportedAmount: parsedCloseAmount,
        discrepancy: roundMoney(parsedCloseAmount - systemAmount), // positive = sobra, negative = falta
      },
    });
  } catch (error) {
    next(error);
  }
}

// EXPENSES (EGRESOS)

export async function createExpense(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;
    const { amount, description, category } = req.body;
    const parsedAmount = parseAmount(amount);

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }
    if (parsedAmount === null || !description || !category) {
      return res.status(400).json({ success: false, message: "Amount, description, and category are required" });
    }

    // The session of whoever registers it; otherwise the newest open one of the restaurant
    const expense = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const session = await findOpenSession(tx, restaurantId, userId);
      if (!session) return null;
      return tx.expense.create({ data: { cashSessionId: session.id, userId, amount: parsedAmount, description, category, restaurantId } });
    });
    if (!expense) {
      return res.status(400).json({ success: false, message: "You must have an open cash session to register expenses" });
    }

    return res.status(201).json({ success: true, message: "Expense registered successfully", expense });
  } catch (error) {
    next(error);
  }
}

// INCOMES (INGRESOS EXTRA)

export async function createIncome(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;
    const { amount, description } = req.body;
    const parsedAmount = parseAmount(amount);

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }
    if (parsedAmount === null || !description) {
      return res.status(400).json({ success: false, message: "Amount and description are required" });
    }

    // The session of whoever registers it; otherwise the newest open one of the restaurant
    const income = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const session = await findOpenSession(tx, restaurantId, userId);
      if (!session) return null;
      return tx.income.create({ data: { cashSessionId: session.id, userId, amount: parsedAmount, description, restaurantId } });
    });
    if (!income) {
      return res.status(400).json({ success: false, message: "You must have an open cash session to register incomes" });
    }

    return res.status(201).json({ success: true, message: "Income registered successfully", income });
  } catch (error) {
    next(error);
  }
}

// SESSION TRANSACTIONS

export async function getSessionTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const sessionId = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(sessionId) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid sessionId or restaurant context missing" });
    }

    // Verify session belongs to restaurant
    const session = await prisma.cashSession.findFirst({
      where: {
        id: sessionId,
        cashRegister: { restaurantId },
      },
    });

    if (!session) {
      return res.status(404).json({ success: false, message: "Cash session not found" });
    }

    const sales = await prisma.sale.findMany({
      where: { cashSessionId: sessionId },
      include: {
        order: true,
        client: true,
      },
    });

    const expenses = await prisma.expense.findMany({
      where: { cashSessionId: sessionId },
      include: {
        user: { select: { name: true } },
      },
    });

    const incomes = await prisma.income.findMany({
      where: { cashSessionId: sessionId },
      include: {
        user: { select: { name: true } },
      },
    });

    return res.status(200).json({
      success: true,
      session: {
        id: session.id,
        openTime: session.openTime,
        closeTime: session.closeTime,
        openAmount: session.openAmount,
        closeAmount: session.closeAmount,
        systemAmount: session.systemAmount,
        status: session.status,
      },
      transactions: {
        sales,
        expenses,
        incomes,
      },
    });
  } catch (error) {
    next(error);
  }
}
