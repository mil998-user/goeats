import { Request, Response, NextFunction } from "express";
import os from "os";
import { prisma } from "../../config/database";
import { OrderType } from "@prisma/client";
import { getTableQrKeys, renewTableQrKey } from "../../utils/tableQrKey";
import { getTableDeleteBlock, tableWithGroup } from "../../utils/tables";

function getLocalIpAddress(): string {
  try {
    const interfaces = os.networkInterfaces();
    const candidateIps: { ip: string; priority: number }[] = [];

    for (const name of Object.keys(interfaces)) {
      const lowerName = name.toLowerCase();
      // Skip virtual / internal / container adapters
      const isVirtual =
        lowerName.includes("virtual") ||
        lowerName.includes("vbox") ||
        lowerName.includes("vmware") ||
        lowerName.includes("loopback") ||
        lowerName.includes("pseudo") ||
        lowerName.includes("vethernet") ||
        lowerName.includes("tap") ||
        lowerName.includes("tun") ||
        lowerName.includes("docker") ||
        lowerName.includes("wsl");

      for (const net of interfaces[name] || []) {
        if (net.family === "IPv4" && !net.internal) {
          // Exclude APIPA (169.254.x.x) and VirtualBox default host-only (192.168.56.x)
          if (net.address.startsWith("169.254.") || net.address.startsWith("192.168.56.")) {
            continue;
          }

          let priority = 1;
          // Priority to Wi-Fi / WLAN interfaces
          if (
            lowerName.includes("wi-fi") ||
            lowerName.includes("wifi") ||
            lowerName.includes("wlan") ||
            lowerName.includes("wireless")
          ) {
            priority = 10;
          } else if (lowerName.includes("ethernet") && !isVirtual) {
            priority = 5;
          } else if (isVirtual) {
            priority = 0;
          }

          candidateIps.push({ ip: net.address, priority });
        }
      }
    }

    if (candidateIps.length > 0) {
      candidateIps.sort((a, b) => b.priority - a.priority);
      return candidateIps[0].ip;
    }
  } catch (e) {
    // fallback
  }
  return "localhost";
}

// Reservations shown on each table: from one hour late up to a week ahead
const RESERVATION_LATE_MS = 60 * 60 * 1000;
const RESERVATION_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

// DINING AREAS

export async function getDiningAreas(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const now = Date.now();
    const [diningAreas, restaurant] = await Promise.all([
      prisma.diningArea.findMany({
        where: { restaurantId },
        include: {
          tables: {
            include: {
              joinedTables: tableWithGroup.include.joinedTables,
              // Only what the floor staff needs: the phone stays in the reservations screen
              reservations: {
                where: {
                  restaurantId,
                  status: { in: ["PENDING", "CONFIRMED"] },
                  reservedAt: { gte: new Date(now - RESERVATION_LATE_MS), lte: new Date(now + RESERVATION_AHEAD_MS) },
                },
                orderBy: { reservedAt: "asc" },
                take: 5,
                select: { id: true, name: true, people: true, reservedAt: true, status: true },
              },
            },
          },
        },
      }),
      prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          parent: { select: { logo: true } },
          wifiSsid: true,
          wifiPassword: true,
          qrOrderingEnabled: true,
        },
      }),
    ]);

    const localIp = getLocalIpAddress();

    return res.status(200).json({
      success: true,
      diningAreas,
      // A branch without a logo uses the one of its central
      restaurant: restaurant && { ...restaurant, logo: restaurant.logo || restaurant.parent?.logo || null, parent: undefined },
      serverNetwork: {
        localIp,
        frontendPort: 5173,
        backendPort: 5000,
        suggestedBaseUrl: localIp !== "localhost" ? `http://${localIp}:5173` : `http://localhost:5173`
      }
    });
  } catch (error) {
    next(error);
  }
}

export async function createDiningArea(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { name } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: "Dining area name is required" });
    }

    const diningArea = await prisma.diningArea.create({
      data: {
        name,
        restaurantId,
      },
    });

    return res.status(201).json({ success: true, message: "Dining area created successfully", diningArea });
  } catch (error) {
    next(error);
  }
}

export async function updateDiningArea(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const area = await prisma.diningArea.findFirst({ where: { id, restaurantId } });
    if (!area) {
      return res.status(404).json({ success: false, message: "Dining area not found in this restaurant" });
    }

    const updatedArea = await prisma.diningArea.update({
      where: { id },
      data: { name },
    });

    return res.status(200).json({ success: true, message: "Dining area updated", diningArea: updatedArea });
  } catch (error) {
    next(error);
  }
}

export async function deleteDiningArea(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const area = await prisma.diningArea.findFirst({ where: { id, restaurantId } });
    if (!area) {
      return res.status(404).json({ success: false, message: "Dining area not found in this restaurant" });
    }

    // Borrar el salon borra sus mesas: ninguna puede tener pedidos abiertos
    const areaTables = await prisma.table.findMany({ where: { diningAreaId: id }, select: { id: true } });
    const block = await getTableDeleteBlock(prisma, areaTables.map((t) => t.id));
    if (block) {
      return res.status(409).json({ success: false, message: `No se puede borrar el salón. ${block}` });
    }

    await prisma.diningArea.delete({ where: { id } });

    return res.status(200).json({ success: true, message: "Dining area and all its tables deleted successfully" });
  } catch (error) {
    next(error);
  }
}

// TABLES

export async function createTable(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { number, capacity, diningAreaId } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    if (!number || !diningAreaId) {
      return res.status(400).json({ success: false, message: "Table number and diningAreaId are required" });
    }

    // Verify dining area belongs to restaurant
    const area = await prisma.diningArea.findFirst({
      where: { id: parseInt(diningAreaId, 10), restaurantId },
    });
    if (!area) {
      return res.status(404).json({ success: false, message: "Dining area not found in this restaurant" });
    }

    const table = await prisma.table.create({
      data: {
        number,
        capacity: capacity ? parseInt(capacity, 10) : 4,
        diningAreaId: area.id,
      },
    });

    return res.status(201).json({ success: true, message: "Table created successfully", table });
  } catch (error) {
    next(error);
  }
}

export async function updateTable(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { number, capacity, status } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    // Verify table belongs to restaurant
    const table = await prisma.table.findFirst({
      where: {
        id,
        diningArea: { restaurantId },
      },
    });
    if (!table) {
      return res.status(404).json({ success: false, message: "Table not found in this restaurant" });
    }

    const updatedTable = await prisma.table.update({
      where: { id },
      data: {
        number,
        capacity: capacity ? parseInt(capacity, 10) : undefined,
        status,
      },
    });

    return res.status(200).json({ success: true, message: "Table updated successfully", table: updatedTable });
  } catch (error) {
    next(error);
  }
}

export async function deleteTable(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    // Verify table belongs to restaurant
    const table = await prisma.table.findFirst({
      where: {
        id,
        diningArea: { restaurantId },
      },
    });
    if (!table) {
      return res.status(404).json({ success: false, message: "Table not found in this restaurant" });
    }

    const block = await getTableDeleteBlock(prisma, [id]);
    if (block) {
      return res.status(409).json({ success: false, message: block });
    }

    await prisma.table.delete({ where: { id } });

    return res.status(200).json({ success: true, message: "Table deleted successfully" });
  } catch (error) {
    next(error);
  }
}


// Secret keys that go inside the QR of each table
export async function getQrKeys(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    return res.status(200).json({ success: true, keys: await getTableQrKeys(req.restaurantId) });
  } catch (error) {
    next(error);
  }
}

export async function renewQrKey(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const table = req.restaurantId ? await prisma.table.findFirst({ where: { id, diningArea: { restaurantId: req.restaurantId } } }) : null;
    if (!table) return res.status(404).json({ success: false, message: "No encontramos esa mesa en tu local." });
    return res.status(200).json({ success: true, key: await renewTableQrKey(id) });
  } catch (error) {
    next(error);
  }
}
