import { claimGift, cleanBirthdayGift, findGift, giftUntil, GIFT_CHOICE, hadGift, lockGift, writeBirthDate } from "../../utils/birthdayGift";
import { checkDailyLimits, getLeftToday } from "../../utils/dailyLimit";
import { getEffectivePrice, isPromoActive, toSaleVariant } from "../../utils/promotions";
import { claimOrderKey, DUPLICATE_ORDER_MESSAGE, itemsSignature, releaseOrderKey } from "../../utils/orderDedup";
import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/database";
import { canShop } from "../../utils/shoppers";
import { findContact, workingRestaurant } from "../../utils/branches";
import { withPictures } from "../branches/menuMirror";
import { publishRestaurant } from "../../config/live";
import { keepPublicList, publicListVersion, readPublicList } from "../../config/publicList";
import { OrderType, OrderStatus, OrderItemStatus, Prisma, Role } from "@prisma/client";
import { pushToStaff } from "../push/notices.service";

// Only approved, active restaurants are visible to the public (marketplace, catalog, QR)
import { getSessionUser } from "../../middlewares/auth";
import { PUBLIC_RESTAURANT } from "../../utils/publicRestaurant";
import { startRestaurantPlan, syncPlanOf } from "../restaurant-plan/restaurantPlan.service";
import { NotificationService } from "../notifications/notification.service";
import { getActiveDeliveryRate } from "../delivery/delivery.controller";
import { isPrepaidOrder } from "../delivery/deliveryMoney";
import { calculateShippingCost, getShippingDistanceKm } from "../../utils/shipping";
import { getRestaurantAverages } from "../ratings/ratings.controller";
import { ADDRESS_TOO_LONG_MESSAGE, buildDeliveryText, getPictureError, roundMoney, getReceiptError, isValidPhone, readCustomerName, simulatedPaymentsAllowed } from "../../utils/validation";
import { hasPlus } from "../../utils/plus";
import { hideRestaurantSecrets } from "../../utils/safeRestaurant";
import { canEditOrder, hideDeliveryPin, isOrderPaid } from "../../utils/orderRules";
import { getGroupNumbers, lockOpenBills, resolveOrderTable, tableWithGroup } from "../../utils/tables";
import { canEncryptSecrets, encryptSecret } from "../../utils/secrets";
import { buildMapIframe, getMapEmbedUrl, isGoogleMapsLink } from "../../utils/maps";
import { getOpenStatus, normalizeOpeningHours, parseWeeklyHours } from "../../utils/openingHours";
import { chooseDish, dishFields, expandMenu, isForAdults } from "../../utils/choiceLists";
import { stringifyChoices } from "../../utils/dishOptions";
import { saleState } from "../../utils/saleRules";
import { ORDER_NOTE_MAX, readItemComments, readOrderNote } from "../../utils/takeAway";
import { disconnectRestaurant, notifyAccount, notifyDeliveryBoard } from "../../config/realtime";
import { promoteApplicant } from "../identity/identity.service";
import { announceTickets, syncKitchenTicket } from "../kitchen/kitchenTickets";
import { isTableOrderToken, tableOrderToken } from "../../utils/tableOrderToken";
import { isTableQrKey } from "../../utils/tableQrKey";

const MAX_MAP_REDIRECTS = 5;
const MAP_LOOKUP_TIMEOUT_MS = 8000;

// Every hop is checked, so a link can't redirect the server to another host
async function followMapsLink(startUrl: string) {
  let currentUrl = startUrl;

  for (let hop = 0; hop <= MAX_MAP_REDIRECTS; hop += 1) {
    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(MAP_LOOKUP_TIMEOUT_MS),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es,en;q=0.9",
      },
    });

    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) {
      return { resolvedUrl: currentUrl, htmlBody: await response.text() };
    }

    const nextUrl = new URL(location, currentUrl).toString();
    if (!isGoogleMapsLink(nextUrl)) {
      return { resolvedUrl: currentUrl, htmlBody: "" };
    }
    currentUrl = nextUrl;
  }

  return { resolvedUrl: currentUrl, htmlBody: "" };
}

// Only Google Maps links and embeds are stored, always rebuilt by the server
function normalizeMapValue(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  if (/<iframe\b/i.test(trimmed)) {
    const embedUrl = getMapEmbedUrl(trimmed);
    return embedUrl ? { value: buildMapIframe(embedUrl) } : { error: true };
  }
  return isGoogleMapsLink(trimmed) ? { value: trimmed } : { error: true };
}


// IVA rates a restaurant can choose. 15 % is the general rate in Ecuador
export const TAX_RATES = [0, 5, 12, 15] as const;

// The customer who asked to open the restaurant; until it is approved, still a customer
const APPLICANT = { id: true, username: true, name: true, email: true, phone: true } as const;

// A branch: its central and the owner of it
const PARENT = {
  id: true, name: true,
  users: { where: { role: Role.RESTAURANT_OWNER }, orderBy: { id: "asc" }, take: 1, select: { id: true, username: true, name: true, role: true, email: true, phone: true, isActive: true } },
} satisfies Prisma.RestaurantSelect;

// The answer of GoEats about a branch reaches its owner, who works from the central
function tellCentral(req: Request, branch: { id: number; name: string; parentId: number | null }, title: string, body: string) {
  if (!branch.parentId) return;
  publishRestaurant(req.app.get("io"), branch.parentId, "restaurant");
  pushToStaff(branch.parentId, [Role.RESTAURANT_OWNER], { kind: "branch", key: `branch:${branch.id}:${Date.now()}`, title, body, url: "/settings?tab=sucursales", ttlMs: 24 * 60 * 60 * 1000 });
}

// The people of a place that closes stop receiving live notices, also in its branches
async function disconnectPlaces(req: Request, id: number) {
  const places = await prisma.restaurant.findMany({ where: { OR: [{ id }, { parentId: id }] }, select: { id: true } });
  for (const place of places) disconnectRestaurant(req.app.get("io"), place.id);
}

// The pictures and the description a branch leaves empty are the ones of its central
const LOOK = { logo: true, coverImage: true, description: true, menuNotice: true } satisfies Prisma.RestaurantSelect;
type Look = { logo: string | null; coverImage: string | null; description: string | null; menuNotice: string | null };
function withCentralLook<T extends Look & { parent: Look | null }>({ parent, ...place }: T) {
  return { ...place, logo: place.logo || parent?.logo || null, coverImage: place.coverImage || parent?.coverImage || null, description: place.description || parent?.description || null, menuNotice: place.menuNotice || parent?.menuNotice || null };
}

// A branch shown together with its brand belongs to the card of the central. Any other place is its own brand
type InBrand = { id: number; parentId: number | null; ownListing: boolean; parent: { name: string } | null };
const brandOf = ({ id, parentId, ownListing, parent }: InBrand) =>
  parentId && !ownListing ? { brandId: parentId, brandName: parent?.name ?? null } : { brandId: id, brandName: null };

// The places of the brand a customer can choose from. null: there is only this one
async function findBrand(place: InBrand & { name: string }) {
  if (place.parentId && place.ownListing) return null;
  const { brandId, brandName } = brandOf(place);
  const places = await prisma.restaurant.findMany({
    where: { AND: [PUBLIC_RESTAURANT, { OR: [{ id: brandId }, { parentId: brandId, ownListing: false }] }, { OR: [{ needsFirstPromo: false }, { id: place.id }] }] },
    orderBy: { id: "asc" },
    select: { id: true, slug: true, name: true, address: true, mapLatitude: true, mapLongitude: true, openingHours: true },
  });
  return places.length > 1 ? { name: brandName ?? place.name, places } : null;
}

export async function getAllRestaurants(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurants = await prisma.restaurant.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        users: {
          select: { id: true, username: true, name: true, role: true, email: true, phone: true, isActive: true },
        },
        applicant: { select: APPLICANT },
        parent: { select: PARENT },
        issuer: true,
      },
    });

    return res.status(200).json({ success: true, restaurants: restaurants.map(hideRestaurantSecrets) });
  } catch (error) {
    next(error);
  }
}

export async function getRestaurantById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "Invalid restaurant ID" });
    }

    // Tenant check: staff can only view their own restaurant
    if (req.user && req.user.role !== "SUPER_ADMIN" && !(await workingRestaurant(req.user, id))) {
      return res.status(403).json({ success: false, message: "Forbidden: Access denied to this restaurant" });
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        issuer: true,
        categories: true,
        subcategories: true,
        parent: { select: { id: true, name: true, ...LOOK, issuer: true } },
      },
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurant not found" });
    }

    // A branch works with the RUC of its central
    const { issuer: centralIssuer, ...parent } = restaurant.parent ?? { issuer: null };
    return res.status(200).json({
      success: true,
      restaurant: hideRestaurantSecrets({ ...restaurant, issuer: restaurant.parent ? centralIssuer : restaurant.issuer, parent: restaurant.parent && parent }),
    });
  } catch (error) {
    next(error);
  }
}

export async function updateRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "Invalid restaurant ID" });
    }

    // Tenant check
    if (req.user && req.user.role !== "SUPER_ADMIN" && !(await workingRestaurant(req.user, id))) {
      return res.status(403).json({ success: false, message: "Forbidden: Access denied to this restaurant" });
    }

    const {
      name,
      logo,
      address,
      phone,
      wifiSsid,
      wifiPassword,
      qrOrderingEnabled,
      isActive,
      payphoneToken,
      bankAccountsJson,
      coverImage,
      description,
      mapLatitude,
      mapLongitude,
      mapIframe,
      reference,
      openingHours,
      faqsJson,
      samePriceAsLocal,
      promoText,
      menuNotice,
      menuExtras,
      birthdayGift,
      taxRate,
      waiterCallEnabled,
      waiterCallWaitMin,
      payBeforeEating,
      reservationsEnabled,
      autoAcceptCash,
      categoryIds,
      subcategoryIds,
    } = req.body;

    // Restaurant options: only real booleans, and a waiter call wait from 0 to 30 minutes
    for (const [label, value] of [["pedir desde la mesa", qrOrderingEnabled], ["llamado al mesero", waiterCallEnabled], ["pagar antes de comer", payBeforeEating], ["reservas", reservationsEnabled], ["aceptar pedidos en efectivo", autoAcceptCash], ["cajas y combos", menuExtras]] as const) {
      if (value !== undefined && typeof value !== "boolean") {
        return res.status(400).json({ success: false, message: `La opción de ${label} no es válida.` });
      }
    }
    if (waiterCallWaitMin !== undefined && !(Number.isInteger(waiterCallWaitMin) && waiterCallWaitMin >= 0 && waiterCallWaitMin <= 30)) {
      return res.status(400).json({ success: false, message: "La espera entre llamados debe ser de 0 a 30 minutos." });
    }

    if (typeof promoText === "string" && promoText.length > 191) {
      return res.status(400).json({ success: false, message: "La oferta no puede superar 191 caracteres." });
    }

    if (menuNotice !== undefined && menuNotice !== null && (typeof menuNotice !== "string" || menuNotice.trim().length > 300)) {
      return res.status(400).json({ success: false, message: "El aviso de la carta puede tener hasta 300 letras." });
    }

    let giftText: string | null | undefined;
    if (birthdayGift !== undefined) {
      const cleaned = cleanBirthdayGift(birthdayGift);
      if ("error" in cleaned) return res.status(400).json({ success: false, message: cleaned.error });
      if (cleaned.gift) {
        // Only a central, with something of its own menu
        const portion = await prisma.menuItemVariant.findFirst({
          where: { id: cleaned.gift.portion, menuItem: { category: { restaurant: { id, parentId: null } } } },
          select: { menuItem: { select: { adultsOnly: true, isActive: true } } },
        });
        if (!portion?.menuItem.isActive) return res.status(400).json({ success: false, message: "Elige para el regalo un plato que esté en tu carta." });
        if (portion.menuItem.adultsOnly) return res.status(400).json({ success: false, message: "El regalo no puede llevar alcohol. Elige otro plato." });
      }
      giftText = cleaned.gift && JSON.stringify(cleaned.gift);
    }

    const pictureError = getPictureError(logo, "El logo") || getPictureError(coverImage, "La portada");
    if (pictureError) {
      return res.status(400).json({ success: false, message: pictureError });
    }

    if (taxRate !== undefined && !(typeof taxRate === "number" && (TAX_RATES as readonly number[]).includes(taxRate))) {
      return res.status(400).json({ success: false, message: "La tasa de IVA debe ser 0, 5, 12 o 15 %." });
    }

    const parsedLat = (mapLatitude !== undefined && mapLatitude !== null && mapLatitude !== "") ? parseFloat(mapLatitude) : null;
    const parsedLng = (mapLongitude !== undefined && mapLongitude !== null && mapLongitude !== "") ? parseFloat(mapLongitude) : null;
    const hasInvalidCoordinates =
      (parsedLat !== null && (!Number.isFinite(parsedLat) || Math.abs(parsedLat) > 90)) ||
      (parsedLng !== null && (!Number.isFinite(parsedLng) || Math.abs(parsedLng) > 180));
    if (hasInvalidCoordinates) {
      return res.status(400).json({ success: false, message: "Las coordenadas del mapa no son válidas." });
    }

    let finalMapIframe: string | null | undefined = undefined;
    if (typeof mapIframe === "string") {
      const normalized = normalizeMapValue(mapIframe);
      if (normalized.error) {
        return res.status(400).json({ success: false, message: "El mapa debe ser un enlace o iframe de Google Maps." });
      }
      finalMapIframe = normalized.value;
    }
    if (parsedLat && parsedLng && (!finalMapIframe || !finalMapIframe.includes("<iframe"))) {
      finalMapIframe = buildMapIframe(`https://maps.google.com/maps?q=${parsedLat},${parsedLng}&z=16&output=embed`);
    }

    // The field comes empty when the owner doesn't replace the saved token
    const newPayphoneToken = typeof payphoneToken === "string" ? payphoneToken.trim() : "";
    if (newPayphoneToken && !canEncryptSecrets()) {
      return res.status(400).json({
        success: false,
        message: "No se puede guardar el token: falta configurar DATA_ENCRYPTION_KEY en el servidor.",
      });
    }

    // Horario: JSON semanal validado o texto corto
    let normalizedOpeningHours: string | null | undefined;
    try {
      normalizedOpeningHours = normalizeOpeningHours(openingHours);
    } catch {
      return res.status(400).json({ success: false, message: "El horario de atención no es válido." });
    }

    const approving = req.user?.role === "SUPER_ADMIN" && (req.body.status === "APPROVED" || req.body.status === "ACTIVE");
    if (approving) {
      const promoted = await promoteApplicant(id);
      if (promoted.error) return res.status(409).json({ success: false, message: promoted.error });
      if (promoted.userId) notifyAccount(req.app.get("io"), promoted.userId);
    }
    const restaurant = await prisma.restaurant.update({
      where: { id },
      data: {
        name,
        logo,
        address,
        phone,
        wifiSsid,
        wifiPassword,
        qrOrderingEnabled,
        payphoneToken: newPayphoneToken ? encryptSecret(newPayphoneToken) : undefined,
        bankAccountsJson,
        coverImage,
        description,
        // A partial update (for example, only one option) keeps the saved location
        mapLatitude: mapLatitude === undefined ? undefined : parsedLat,
        mapLongitude: mapLongitude === undefined ? undefined : parsedLng,
        mapIframe: finalMapIframe,
        reference,
        openingHours: normalizedOpeningHours,
        faqsJson,
        samePriceAsLocal: typeof samePriceAsLocal === "boolean" ? samePriceAsLocal : undefined,
        menuNotice: menuNotice === undefined ? undefined : menuNotice?.trim() || null,
        menuExtras,
        birthdayGift: giftText,
        promoText: typeof promoText === "string" ? (promoText.trim() || null) : undefined,
        taxRate,
        waiterCallEnabled,
        waiterCallWaitMin,
        payBeforeEating,
        reservationsEnabled,
        autoAcceptCash,
        categories: categoryIds ? { set: categoryIds.map((cid: number) => ({ id: cid })) } : undefined,
        subcategories: subcategoryIds ? { set: subcategoryIds.map((sid: number) => ({ id: sid })) } : undefined,
        isActive: req.user?.role === "SUPER_ADMIN" ? isActive : undefined, // Only SuperAdmin can activate/deactivate
        closedByOwner: req.user?.role === "SUPER_ADMIN" && typeof isActive === "boolean" ? false : undefined,
        status: (req.user?.role === "SUPER_ADMIN" && req.body.status) ? req.body.status : undefined,
      },
      include: {
        users: {
          where: { role: "RESTAURANT_OWNER" },
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Notificaciones por cambio de estado del restaurante (Sección 4 y 5 del Plan)
    if (req.user?.role === "SUPER_ADMIN" && (req.body.status === "APPROVED" || req.body.status === "ACTIVE")) {
      await prisma.user.updateMany({ where: { restaurantId: restaurant.id, role: "RESTAURANT_OWNER" }, data: { isActive: true } });
      await startRestaurantPlan(restaurant.id);
    }
    if (req.user?.role === "SUPER_ADMIN") await syncPlanOf(req.app.get("io"), restaurant.id);
    // Local apagado, rechazado o suspendido: su personal deja de recibir avisos en tiempo real
    if (!restaurant.isActive || restaurant.status === "REJECTED" || restaurant.status === "SUSPENDED") {
      await disconnectPlaces(req, restaurant.id);
    }
    if (req.body.status && restaurant.users.length > 0) {
      const owner = restaurant.users[0];
      if (owner.email) {
        if (req.body.status === "APPROVED") {
          NotificationService.notifyRestaurantApproved(
            { id: restaurant.id, name: restaurant.name },
            { id: owner.id, name: owner.name, email: owner.email }
          ).catch((e) => console.warn("[Email] Error approved restaurant:", e));
        } else if (req.body.status === "REJECTED") {
          await prisma.user.updateMany({
            where: { restaurantId: restaurant.id, role: "RESTAURANT_OWNER" },
            data: { isActive: false },
          });
          NotificationService.notifyRestaurantRejected(
            { id: restaurant.id, name: restaurant.name },
            { id: owner.id, name: owner.name, email: owner.email },
            req.body.rejectReason
          ).catch((e) => console.warn("[Email] Error rejected restaurant:", e));
        } else if (req.body.status === "UNDER_REVIEW") {
          NotificationService.notifyRestaurantUnderReview(
            { id: restaurant.id, name: restaurant.name },
            { id: owner.id, name: owner.name, email: owner.email }
          ).catch((e) => console.warn("[Email] Error under review restaurant:", e));
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: "Restaurant configuration updated successfully",
      restaurant: hideRestaurantSecrets(restaurant),
    });
  } catch (error) {
    next(error);
  }
}

export async function getPublicRestaurantCatalog(req: Request, res: Response, next: NextFunction) {
  try {
    const { slug } = req.params;
    const found = await prisma.restaurant.findUnique({
      where: { slug: slug.toLowerCase().trim(), ...PUBLIC_RESTAURANT },
      select: {
        parent: { select: { ...LOOK, name: true } },
        parentId: true,
        ownListing: true,
        id: true,
        name: true,
        slug: true,
        logo: true,
        address: true,
        phone: true,
        wifiSsid: true,
        wifiPassword: true,
        qrOrderingEnabled: true,
        waiterCallEnabled: true,
        waiterCallWaitMin: true,
        payBeforeEating: true,
        reservationsEnabled: true,
        bankAccountsJson: true,
        coverImage: true,
        description: true,
        mapLatitude: true,
        mapLongitude: true,
        mapIframe: true,
        reference: true,
        openingHours: true,
        faqsJson: true,
        menuNotice: true,
        categories: {
          select: { id: true, name: true }
        },
        subcategories: {
          select: { id: true, name: true }
        }
      },
    });

    if (!found) {
      return res.status(404).json({ success: false, message: "Restaurant not found or inactive" });
    }
    const restaurant = withCentralLook(found);

    // The four lookups below do not depend on each other, so they run together:
    // with a remote database each one costs a full round trip
    const [diningAreas, savedMenu, deliveryRate, ratings, brand] = await Promise.all([
    // Load active dining areas & tables
    prisma.diningArea.findMany({
      where: { restaurantId: restaurant.id },
      include: {
        tables: {
          select: { id: true, number: true, status: true },
        },
      },
    }),

    // Load menu categories and items (excluding recipes & internal cost detail)
    prisma.menuCategory.findMany({
      where: { restaurantId: restaurant.id },
      include: {
        items: {
          where: { isActive: true },
          include: {
            variants: {
              select: { id: true, name: true, price: true, promoPrice: true, plusPromoPrice: true, promoEndsAt: true, stockLimit: true, options: true, sourceId: true },
            },
          },
        },
      },
    }),
      getActiveDeliveryRate(),
      getRestaurantAverages([restaurant.id]),
      // Whoever is at a table orders there, never from another place
      req.query.tableId ? null : findBrand(found),
    ]);

    const menuCategories = await expandMenu(restaurant.id, await withPictures(savedMenu));

    // The Wi-Fi password is only for people at a table of this restaurant
    const tableId = Number(req.query.tableId);
    const isAtTable = diningAreas.some((area) => area.tables.some((table) => table.id === tableId)) && (await isTableQrKey(tableId, req.query.k));
    const { basePrice, pricePerKm } = deliveryRate;
    // A Plus member sees their own prices; everyone else, how much they would pay with it
    const viewer = req.headers.authorization?.startsWith("Bearer ") ? await getSessionUser(req.headers.authorization.split(" ")[1]) : null;
    const isPlus = !!viewer && canShop(viewer.role) && (await hasPlus(viewer.userId));
    const now = new Date();
    const rating = ratings.get(restaurant.id);
    const leftToday = await getLeftToday(prisma, menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants));

    return res.status(200).json({
      success: true,
      restaurant: {
        ...restaurant,
        wifiPassword: isAtTable ? restaurant.wifiPassword : null,
        ratingAverage: rating?.average ?? null,
        ratingCount: rating?.count ?? 0,
      },
      diningAreas,
      atTable: isAtTable, // the QR of the table was really scanned
      // Buyers see the price of today; during a promotion, also the normal one
      menuCategories: menuCategories.map((category) => ({
        ...category,
        // Un plato sin presentación de precio no se puede vender: no se muestra
        items: category.items
          .filter((item) => item.variants.length > 0)
          .map((item) => ({
            ...item,
            // baseId: the same dish in every place of the brand
            variants: item.variants.map(({ sourceId, ...variant }) => ({ ...toSaleVariant(variant, { isPlus, now }), baseId: sourceId ?? variant.id, leftToday: leftToday.get(variant.id) ?? null })),
          })),
      })).filter((category) => category.items.length > 0),
      deliveryRate: { basePrice, pricePerKm },
      brand,
      maxDeliveryKm: MAX_DELIVERY_KM,
    });
  } catch (error) {
    next(error);
  }
}

export async function getPublicRestaurantList(req: Request, res: Response, next: NextFunction) {
  try {
    const kept = readPublicList();
    if (kept) return res.status(200).json({ success: true, restaurants: kept, maxDeliveryKm: MAX_DELIVERY_KM });
    const asOf = publicListVersion();

    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7));
    startOfWeek.setHours(0, 0, 0, 0);

    const restaurants = await prisma.restaurant.findMany({
      // A new restaurant shows up here once it has its first promotion
      where: { ...PUBLIC_RESTAURANT, needsFirstPromo: false },
      orderBy: { createdAt: "desc" },
      select: {
        parent: { select: { ...LOOK, name: true } },
        parentId: true,
        ownListing: true,
        id: true,
        name: true,
        slug: true,
        logo: true,
        coverImage: true,
        description: true,
        address: true,
        // Each phone works out by itself which ones reach it: the place of a visitor is never sent here
        mapLatitude: true,
        mapLongitude: true,
        phone: true,
        createdAt: true,
        samePriceAsLocal: true,
        promoText: true,
        openingHours: true,
        menuNotice: true,
        categories: {
          select: { id: true, name: true }
        },
        subcategories: {
          select: { id: true, name: true }
        }
      },
    });

    const restaurantIds = restaurants.map((restaurant) => restaurant.id);
    const now = new Date();
    // Independent lookups run together to save round trips to the database
    const [weeklyOrderCounts, promoDishes, ratings] = await Promise.all([
      prisma.order.groupBy({
        by: ["restaurantId"],
        where: {
          restaurantId: { in: restaurantIds },
          createdAt: { gte: startOfWeek },
          status: { not: OrderStatus.CANCELLED },
        },
        _count: { _all: true },
      }),
      // Restaurants with a dish on promotion today appear among the offers
      prisma.menuItemVariant.findMany({
        where: {
          promoPrice: { not: null },
          promoEndsAt: { gt: now },
          menuItem: { isActive: true, category: { restaurantId: { in: restaurantIds } } },
        },
        select: { price: true, promoPrice: true, promoEndsAt: true, menuItem: { select: { saleRules: true, category: { select: { restaurantId: true } } } } },
      }),
      getRestaurantAverages(restaurantIds),
    ]);
    const orderCountByRestaurantId = new Map(
      weeklyOrderCounts.map((entry) => [entry.restaurantId, entry._count._all])
    );
    const withPromo = new Set(
      promoDishes.filter((dish) => isPromoActive(dish, now) && saleState(dish.menuItem.saleRules, dish.menuItem.category.restaurantId, now).listed).map((dish) => dish.menuItem.category.restaurantId)
    );

    const list = restaurants.map((found) => ({ ...withCentralLook(found), ...brandOf(found) })).map((restaurant) => ({
      ...restaurant,
      ratingAverage: ratings.get(restaurant.id)?.average ?? null,
      ratingCount: ratings.get(restaurant.id)?.count ?? 0,
      promoText: restaurant.promoText || (withPromo.has(restaurant.id) ? "Platos en promoción" : null),
      ordersThisWeek: orderCountByRestaurantId.get(restaurant.id) || 0,
    }));
    keepPublicList(list, asOf);

    return res.status(200).json({ success: true, restaurants: list, maxDeliveryKm: MAX_DELIVERY_KM });
  } catch (error) {
    next(error);
  }
}

// Farthest delivery accepted, in a straight line from the restaurant (provisional, 25 nov)
const MAX_DELIVERY_KM = Number(process.env.DELIVERY_MAX_KM) || 10;
class PriceChangedError extends Error {
  constructor(public total: number) {
    super("price changed");
  }
}
class OrderLockedError extends Error {}
class AdultsOnlyError extends Error {}

// Beer and the like: whoever orders says they are an adult, and the ID is asked for when it is handed over
function askAdult(body: { isAdult?: unknown }) {
  if (body?.isAdult !== true) throw new AdultsOnlyError("Tu pedido lleva alcohol. Confirma que tienes 18 años o más.");
  return true;
}

// The birthday gift of this place for whoever is looking: ready to ask for, or waiting for their date
export async function getMyBirthdayGift(req: Request, res: Response, next: NextFunction) {
  try {
    const place = await prisma.restaurant.findUnique({ where: { slug: req.params.slug.toLowerCase().trim(), ...PUBLIC_RESTAURANT }, select: { id: true, parentId: true } });
    const userId = req.user!.userId;
    const found = place && canShop(req.user!.role) ? await findGift(prisma, place) : null;
    if (!place || !found) return res.status(200).json({ success: true, gift: null });
    const [user, used] = await Promise.all([prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { birthDate: true } }), hadGift(prisma, place, userId)]);
    const until = user.birthDate && giftUntil(user.birthDate, found.gift);
    if (used || (user.birthDate && !until)) return res.status(200).json({ success: true, gift: null });
    const { daysBefore, daysAfter, minOrder, freeExtras, types } = found.gift;
    return res.status(200).json({
      success: true,
      gift: { variantId: found.variant.id, until, birthDate: writeBirthDate(user.birthDate), daysBefore, daysAfter, minOrder, freeExtras, types },
    });
  } catch (error) {
    next(error);
  }
}

// How a table order is going, for the phone that placed it: only dishes and their state, no names or prices
export async function getTableOrderStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId) || orderId <= 0 || !isTableOrderToken(orderId, req.query.token)) {
      return res.status(404).json({ success: false, message: "Pedido no encontrado" });
    }
    // Joined tables: its dishes may be in another bill now
    const asked = await prisma.order.findUnique({ where: { id: orderId }, select: { mergedIntoId: true } });
    const order = await prisma.order.findFirst({
      where: { id: asked?.mergedIntoId ?? orderId, type: OrderType.DINE_IN, restaurant: { slug: req.params.slug } },
      select: {
        id: true,
        status: true,
        total: true,
        table: { select: { number: true } },
        items: {
          select: { quantity: true, price: true, status: true, choices: true, variant: { select: { name: true, menuItem: { select: { name: true } } } } },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Pedido no encontrado" });
    }
    return res.status(200).json({
      success: true,
      order: {
        id: order.id,
        status: order.status,
        total: order.total,
        tableNumber: order.table?.number ?? null,
        items: order.items.map((item) => ({
          name: item.variant.menuItem.name,
          variant: item.variant.name,
          choices: item.choices,
          quantity: item.quantity,
          price: item.price,
          status: item.status,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createPublicOrder(req: Request, res: Response, next: NextFunction) {
  let orderKey: string | null = null;
  try {
    const { slug } = req.params;
    const { 
      type, 
      tableId, 
      customerName, 
      comments, 
      items, 
      deliveryAddress, 
      deliveryReference,
      deliveryObservation,
      deliveryPhone, 
      deliveryLat, 
      deliveryLng, 
      paymentMethod, 
      paymentReceipt, 
      payphoneTransactionId
    } = req.body;

    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: slug.toLowerCase().trim(), ...PUBLIC_RESTAURANT }
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurant not found or inactive" });
    }
    req.restaurantId = restaurant.id; // For the live notice of the route

    if (!type || !customerName || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Type, customerName, and non-empty items are required" });
    }

    if (type !== "DINE_IN" && type !== "TAKEOUT" && type !== "DELIVERY") {
      return res.status(400).json({ success: false, message: "Invalid order type" });
    }

    // Pedidos en linea solo dentro del horario configurado (en la mesa el personal ya esta atendiendo)
    const week = parseWeeklyHours(restaurant.openingHours);
    if (week && type !== "DINE_IN" && !getOpenStatus(week).isOpen) {
      return res.status(409).json({ success: false, message: `El restaurante está cerrado. ${getOpenStatus(week).label}.` });
    }

    const typeEnum = type === "DINE_IN" ? OrderType.DINE_IN : (type === "TAKEOUT" ? OrderType.TAKEOUT : OrderType.DELIVERY);
    const method = paymentMethod || "CASH";

    if (method !== "CASH" && method !== "CARD" && method !== "TRANSFER") {
      return res.status(400).json({ success: false, message: "Invalid payment method" });
    }

    const cleanName = readCustomerName(customerName);
    if (!cleanName) {
      return res.status(400).json({ success: false, message: "Escribe tu nombre (hasta 100 letras)." });
    }

    // Domicilio: direccion que quepa en la base y un telefono valido para que el motorizado llame
    const deliveryText = typeEnum === OrderType.DELIVERY ? buildDeliveryText(deliveryAddress, deliveryReference, deliveryObservation) : null;
    if (typeEnum === OrderType.DELIVERY && (!deliveryAddress || !deliveryPhone)) {
      return res.status(400).json({ success: false, message: "Delivery address and phone are required" });
    }
    if (typeEnum === OrderType.DELIVERY && !deliveryText) {
      return res.status(400).json({ success: false, message: ADDRESS_TOO_LONG_MESSAGE });
    }
    if (typeEnum === OrderType.DELIVERY && !isValidPhone(deliveryPhone)) {
      return res.status(400).json({ success: false, message: "Escribe un teléfono válido para que el motorizado te llame." });
    }

    // Take-away: the restaurant needs who picks it up and a phone to call (bosses, 17 nov)
    const phoneText = typeof deliveryPhone === "string" ? deliveryPhone.trim() : "";
    if (typeEnum === OrderType.TAKEOUT && !/^\+?\d[\d ()-]{6,19}$/.test(phoneText)) {
      return res.status(400).json({ success: false, message: "Escribe un teléfono para avisarte cuando tu pedido esté listo." });
    }

    // Order note written by the customer; kitchen and comanda show it
    const orderNote = readOrderNote(comments);

    const parsedDeliveryLat = typeEnum === OrderType.DELIVERY && deliveryLat != null ? Number(deliveryLat) : null;
    const parsedDeliveryLng = typeEnum === OrderType.DELIVERY && deliveryLng != null ? Number(deliveryLng) : null;
    const hasInvalidCoordinates =
      (parsedDeliveryLat !== null && !(Math.abs(parsedDeliveryLat) <= 90)) ||
      (parsedDeliveryLng !== null && !(Math.abs(parsedDeliveryLng) <= 180));

    if (hasInvalidCoordinates) {
      return res.status(400).json({ success: false, message: "Invalid delivery coordinates" });
    }

    if (typeEnum !== OrderType.DINE_IN && method === "CARD") {
      if (!simulatedPaymentsAllowed()) {
        return res.status(400).json({ success: false, message: "El pago con tarjeta aún no está disponible." });
      }
      if (!payphoneTransactionId) {
        return res.status(400).json({ success: false, message: "Card transaction ID is required" });
      }
    }

    if (typeEnum !== OrderType.DINE_IN && method === "TRANSFER") {
      const receiptError = getReceiptError(paymentReceipt);
      if (receiptError) return res.status(400).json({ success: false, message: receiptError });
    }

    if (typeEnum === OrderType.DINE_IN) {
      if (!restaurant.qrOrderingEnabled) {
        return res.status(409).json({ success: false, code: "QR_ORDERING_OFF", message: "Este local toma los pedidos con el mesero. Llámalo desde aquí y te atiende en tu mesa." });
      }
      if (!tableId) {
        return res.status(400).json({ success: false, message: "Escanea el código QR de tu mesa para pedir." });
      }
      if (!(await isTableQrKey(parseInt(tableId, 10), req.body.tableKey))) {
        return res.status(403).json({ success: false, code: "TABLE_KEY", message: TABLE_KEY_MESSAGE });
      }
    }

    let initialStatus: OrderStatus = OrderStatus.PENDING;
    let finalPaymentStatus = "PENDING";

    if (typeEnum === OrderType.DINE_IN) {
      // A restaurant that charges first keeps the table order waiting for the register
      initialStatus = restaurant.payBeforeEating ? OrderStatus.PENDING : OrderStatus.PREPARING;
    } else {
      // Already paid: straight to the kitchen. Cash and transfer wait for the register
      if (method === "CARD") {
        initialStatus = OrderStatus.PREPARING;
        finalPaymentStatus = "APPROVED";
      } else if (method === "CASH" && restaurant.autoAcceptCash) {
        // El local eligio aceptar solo los pedidos en efectivo: van directo a cocina y se cobran al entregar.
        // La transferencia sigue esperando, porque alguien tiene que revisar el comprobante
        initialStatus = OrderStatus.PREPARING;
      }
    }

    // Customer session: required for delivery and take-away, optional at the table
    let customerId: number | null = null;
    let isPlusClient = false;

    const authHeader = req.headers.authorization;
    const session = authHeader && authHeader.startsWith("Bearer ") ? await getSessionUser(authHeader.split(" ")[1]) : null;
    if (session && canShop(session.role)) {
      customerId = session.userId;
      isPlusClient = await hasPlus(customerId);
    }
    if (typeEnum !== OrderType.DINE_IN && !customerId) {
      if (session) return res.status(403).json({ success: false, message: "Esta cuenta es de trabajo. Para pedir comida entra con tu cuenta personal." });
      return res.status(401).json({ success: false, message: "Inicia sesión para pedir." });
    }

    // Para llevar: "Agregar platos" suma al mismo pedido mientras siga abierto, sin pagar y en efectivo (8 dic).
    // Si ya no se puede, responde 409 con code ORDER_LOCKED y la app pregunta si crear uno nuevo
    if (req.body?.addToOrderId !== undefined && req.body?.addToOrderId !== null) {
      const targetId = Number(req.body.addToOrderId);
      if ((typeEnum !== OrderType.TAKEOUT && typeEnum !== OrderType.DELIVERY) || !Number.isInteger(targetId)) {
        return res.status(400).json({ success: false, message: "Solo se pueden agregar platos a un pedido para llevar o a domicilio." });
      }
      const isDelivery = typeEnum === OrderType.DELIVERY;
      const target = await prisma.order.findFirst({
        where: { id: targetId, restaurantId: restaurant.id, customerId, type: typeEnum },
        select: { id: true, status: true, paymentStatus: true, payphoneTransactionId: true, paymentMethodString: true, total: true, deliveryDriverId: true, sale: { select: { id: true } } },
      });
      if (!target) {
        return res.status(404).json({ success: false, message: isDelivery ? "No encontramos tu pedido a domicilio." : "No encontramos tu pedido para llevar." });
      }
      // Domicilio (17 dic): solo mientras el local no lo acepta, sin motorizado y en efectivo.
      // Despues la cocina ya empezo y el motorizado paga al local segun lo que lleva
      const LOCKED = isDelivery
        ? "Tu pedido a domicilio ya no se puede modificar (el local ya lo aceptó o no se paga en efectivo)."
        : "Tu pedido ya no se puede modificar (ya está pagado, entregado o se pagó por transferencia o tarjeta).";
      const deliveryLocked = isDelivery && (target.status !== OrderStatus.PENDING || target.deliveryDriverId !== null);
      if (deliveryLocked || !canEditOrder(target) || target.sale || isOrderPaid(target) || target.paymentMethodString !== "CASH") {
        return res.status(409).json({ success: false, code: "ORDER_LOCKED", message: LOCKED });
      }

      const appendKey = ["append", target.id, itemsSignature(items)].join("|");
      if (!claimOrderKey(appendKey)) {
        return res.status(409).json({ success: false, message: DUPLICATE_ORDER_MESSAGE });
      }
      orderKey = appendKey;

      let ticketed = false;
      const updated = await prisma.$transaction(async (tx) => {
        await checkDailyLimits(tx, items);

        // Se reclama el pedido: si la caja lo cobro o cambio de estado mientras tanto, no se toca
        const claimed = await tx.order.updateMany({
          where: { id: target.id, status: target.status, sale: null, paymentStatus: target.paymentStatus, ...(isDelivery ? { deliveryDriverId: null } : {}) },
          data: { updatedAt: new Date() },
        });
        if (claimed.count === 0) throw new OrderLockedError(LOCKED);

        let added = 0;
        let needsId = false;
        const newItems = [];
        for (const item of items) {
          const variantId = parseInt(item.variantId, 10);
          const quantity = Number(item.quantity);
          if (!Number.isInteger(variantId)) throw new Error("Uno de los platos no es válido.");
          if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 99) {
            throw new Error("Item quantity must be a whole number between 1 and 99");
          }
          const variant = await tx.menuItemVariant.findFirst({
            where: { id: variantId, menuItem: { isActive: true, category: { restaurantId: restaurant.id } } },
            include: { menuItem: { select: dishFields } },
          });
          if (!variant) throw new Error("Uno de los platos ya no está disponible. Actualiza el menú e inténtalo de nuevo.");
          const chosen = await chooseDish(tx, restaurant.id, variant, item.choices);
          if (isForAdults(variant, chosen.choices)) needsId = askAdult(req.body);
          const price = roundMoney(getEffectivePrice(variant, { isPlus: isPlusClient }) + chosen.extra);
          added += price * quantity;
          newItems.push({ variantId, quantity, price, comments: readItemComments(item, false), choices: stringifyChoices(chosen.choices), status: OrderItemStatus.PENDING });
        }

        const expected = Number(req.body?.expectedTotal);
        if (req.body?.expectedTotal !== undefined && Number.isFinite(expected) && Math.abs(expected - added) > 0.009) {
          throw new PriceChangedError(Math.round(added * 100) / 100);
        }

        const saved = await tx.order.update({
          where: { id: target.id },
          data: {
            // Platos nuevos regresan a cocina un pedido que ya estaba listo
            status: target.status === OrderStatus.READY ? OrderStatus.PREPARING : target.status,
            total: roundMoney(target.total + added),
            needsId: needsId || undefined,
            items: { create: newItems },
          },
          include: {
            items: { include: { variant: { include: { menuItem: true } } } },
            table: tableWithGroup,
            customer: { select: { id: true, name: true, role: true, isPlus: true } },
          },
        });
        ticketed = await syncKitchenTicket(tx, target.id);
        return saved;
      });

      const io = req.app.get("io");
      if (io) {
        if (ticketed) announceTickets(io, restaurant.id);
        const { paymentReceipt: _receipt, ...lightOrder } = updated;
        io.to(`restaurant-${restaurant.id}`).to(`order-${updated.id}`).emit("order-status-updated", hideDeliveryPin(lightOrder));
        if (updated.status !== OrderStatus.PENDING) io.to(`restaurant-${restaurant.id}`).emit("kitchen-items-added", { orderId: updated.id });
      }
      const { paymentReceipt: _r, ...safeUpdated } = updated;
      return res.status(200).json({ success: true, appended: true, message: "Agregamos los platos a tu pedido.", order: isDelivery ? safeUpdated : hideDeliveryPin(safeUpdated) });
    }

    // Delivery needs the point on the map and has to be inside the area GoEats covers
    if (typeEnum === OrderType.DELIVERY) {
      if (parsedDeliveryLat === null || parsedDeliveryLng === null || !Number.isFinite(parsedDeliveryLat) || !Number.isFinite(parsedDeliveryLng)) {
        return res.status(400).json({ success: false, message: "Marca tu ubicación en el mapa para el envío." });
      }
      const km = getShippingDistanceKm(restaurant.mapLatitude, restaurant.mapLongitude, parsedDeliveryLat, parsedDeliveryLng);
      if (restaurant.mapLatitude != null && restaurant.mapLongitude != null && km > MAX_DELIVERY_KM) {
        return res.status(400).json({
          success: false,
          message: `Tu dirección está a ${km.toFixed(1)} km del local. Este local entrega hasta ${MAX_DELIVERY_KM} km.`,
        });
      }
    }

    // The same order sent twice in a row (double tap or a network retry) is saved only once
    const candidateKey = ["public", restaurant.id, customerId ?? req.ip ?? "-", typeEnum, tableId ?? "-", cleanName.toLowerCase(), itemsSignature(items)].join("|");
    if (!claimOrderKey(candidateKey)) {
      return res.status(409).json({ success: false, message: DUPLICATE_ORDER_MESSAGE });
    }
    orderKey = candidateKey;

    // The server decides the shipping price, the browser only shows it
    let costEnvio = 0;
    if (typeEnum === OrderType.DELIVERY && !isPlusClient) {
      const rate = await getActiveDeliveryRate();
      const distanceKm = getShippingDistanceKm(
        restaurant.mapLatitude,
        restaurant.mapLongitude,
        parsedDeliveryLat,
        parsedDeliveryLng
      );
      costEnvio = calculateShippingCost(rate, distanceKm);
    }

    // Run transaction
    let ticketed = false;
    const gift = req.body?.birthdayGift && typeof req.body.birthdayGift === "object" ? req.body.birthdayGift : null;
    const giftLine = gift && (await findGift(prisma, restaurant));
    const order = await prisma.$transaction(async (tx) => {
      if (gift) await lockGift(tx, customerId);
      await checkDailyLimits(tx, giftLine ? [...items, { variantId: giftLine.variant.id, quantity: 1 }] : items);

      let calculatedTotal = 0;
      let needsId = false;
      const orderItemsData = [];

      for (const item of items) {
        const variantId = parseInt(item.variantId, 10);
        const quantity = Number(item.quantity);
        if (!Number.isInteger(variantId)) throw new Error("Uno de los platos no es válido.");

        if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 99) {
          throw new Error("Item quantity must be a whole number between 1 and 99");
        }

        const variant = await tx.menuItemVariant.findFirst({
          where: { id: variantId, menuItem: { isActive: true, category: { restaurantId: restaurant.id } } },
          include: { menuItem: { select: dishFields } },
        });

        if (!variant) {
          throw new Error("Uno de los platos ya no está disponible. Actualiza el menú e inténtalo de nuevo.");
        }

        // The server charges the promotion while it lasts
        const chosen = await chooseDish(tx, restaurant.id, variant, item.choices);
          if (isForAdults(variant, chosen.choices)) needsId = askAdult(req.body);
        const price = roundMoney(getEffectivePrice(variant, { isPlus: isPlusClient }) + chosen.extra);
        const subtotal = price * quantity;
        calculatedTotal += subtotal;

        orderItemsData.push({
          variantId,
          quantity,
          price,
          // Customers can't mark take-away dishes; only the cashier can
          comments: readItemComments(item, false),
          choices: stringifyChoices(chosen.choices),
          forTable: null as string | null,
          giftFor: null as number | null,
          status: OrderItemStatus.PENDING,
        });
      }

      // The birthday gift goes with the paid dishes of this order
      if (gift && customerId) {
        const claimed = await claimGift(tx, restaurant, customerId, typeEnum, roundMoney(calculatedTotal));
        const chosen = await chooseDish(tx, restaurant.id, claimed.variant, gift.choices);
        if (isForAdults(claimed.variant, chosen.choices)) needsId = askAdult(req.body);
        const price = claimed.gift.freeExtras ? 0 : chosen.extra;
        const choices = [GIFT_CHOICE, ...chosen.choices.map((choice) => (claimed.gift.freeExtras ? { ...choice, price: 0 } : choice))];
        calculatedTotal += price;
        orderItemsData.push({ variantId: claimed.variant.id, quantity: 1, price, comments: readItemComments(gift, false), choices: stringifyChoices(choices), forTable: null, giftFor: customerId, status: OrderItemStatus.PENDING });
      }

      // The customer saw a total; if a price or a promotion changed meanwhile, they confirm the new one
      const expected = Number(req.body?.expectedTotal);
      if (req.body?.expectedTotal !== undefined && Number.isFinite(expected) && Math.abs(expected - (calculatedTotal + costEnvio)) > 0.009) {
        throw new PriceChangedError(Math.round((calculatedTotal + costEnvio) * 100) / 100);
      }

      // Dine-in table handling. A joined table sends the order to the main table of the group
      let orderTableId: number | null = null;
      if (typeEnum === OrderType.DINE_IN && tableId) {
        const parsedTableId = parseInt(tableId, 10);
        orderTableId = await resolveOrderTable(tx, parsedTableId, restaurant.id);

        if (!orderTableId) {
          throw new Error("No encontramos tu mesa. Escanea otra vez el código QR o llama al mesero.");
        }

        // Dos celulares de la misma mesa pidiendo a la vez esperan su turno aqui: el segundo ya ve la cuenta
        // que abrio el primero y se suma a ella, en vez de abrir otra (18 dic)
        await tx.$queryRaw`SELECT id FROM \`Table\` WHERE id = ${orderTableId} FOR UPDATE`;

        // Otro plato pedido desde la misma mesa se suma a su cuenta abierta (17 dic), asi la caja cobra
        // una sola cuenta y la mesa se libera. Una cuenta ya cobrada no se toca: va en un pedido nuevo
        // Lectura con bloqueo: ve la cuenta aunque el otro celular la haya abierto hace un instante
        const [openOrder] = await lockOpenBills(tx, [orderTableId], restaurant.id);

        // Mesas unidas: el plato queda marcado para la mesa cuyo codigo se escaneo
        if ((await getGroupNumbers(tx, orderTableId)).length > 0) {
          const scanned = await tx.table.findUnique({ where: { id: parsedTableId }, select: { number: true } });
          for (const item of orderItemsData) item.forTable = scanned?.number ?? null;
        }
        if (openOrder) {
          const claimed = await tx.order.updateMany({
            where: { id: openOrder.id, status: openOrder.status, sale: null },
            data: { updatedAt: new Date() },
          });
          if (claimed.count > 0) {
            const joinedNote = orderNote
              ? (openOrder.comments ? `${openOrder.comments} / ${orderNote}` : orderNote).slice(0, ORDER_NOTE_MAX)
              : openOrder.comments;
            const merged = await tx.order.update({
              where: { id: openOrder.id },
              data: {
                // Platos nuevos regresan a cocina una cuenta que ya estaba lista
                status: openOrder.status === OrderStatus.READY ? OrderStatus.PREPARING : openOrder.status,
                total: roundMoney(openOrder.total + calculatedTotal),
                needsId: needsId || undefined,
                comments: joinedNote,
                items: { create: orderItemsData },
              },
              include: {
                items: { include: { variant: { include: { menuItem: true } } } },
                table: tableWithGroup,
                mozo: { select: { id: true, name: true, role: true } },
                customer: { select: { id: true, name: true, role: true, isPlus: true } },
              },
            });
            ticketed = await syncKitchenTicket(tx, openOrder.id);
            return { ...merged, appended: true as const };
          }
        }

        // Set table status to occupied
        await tx.table.update({
          where: { id: orderTableId },
          data: { status: "OCCUPIED" },
        });
      }

      // Create the order
      const generatedPin = typeEnum === OrderType.DELIVERY ? Math.floor(1000 + Math.random() * 9000).toString() : null;

      const newOrder = await tx.order.create({
        data: {
          type: typeEnum,
          status: initialStatus,
          tableId: orderTableId,
          mozoId: null, // public order has no waiter
          customerId: customerId, // link to customer if authenticated
          customerName: cleanName,
          needsId,
          comments: orderNote,
          shippingCost: costEnvio,
          // A page left open since before 22 Dec 2026 asked to transfer the shipping too: that order keeps the old terms
          shippingPaidToDriver: typeEnum === OrderType.DELIVERY && (method === "CASH" || req.body?.shippingToDriver === true),
          isPlusOrder: typeEnum === OrderType.DELIVERY && isPlusClient,
          total: roundMoney(calculatedTotal + costEnvio),
          deliveryAddress: deliveryText?.address ?? null,
          deliveryObservation: deliveryText?.observation ?? null,
          deliveryPhone: typeEnum === OrderType.DELIVERY ? String(deliveryPhone).trim() : typeEnum === OrderType.TAKEOUT ? phoneText : null,
          deliveryLat: parsedDeliveryLat,
          deliveryLng: parsedDeliveryLng,
          deliveryPin: generatedPin,
          restaurantId: restaurant.id,
          paymentMethodString: method,
          // Solo una transferencia en linea guarda su comprobante (ya validado arriba)
          paymentReceipt: typeEnum !== OrderType.DINE_IN && method === "TRANSFER" ? paymentReceipt : null,
          paymentStatus: finalPaymentStatus,
          payphoneTransactionId: typeEnum !== OrderType.DINE_IN && method === "CARD" ? String(payphoneTransactionId).slice(0, 100) : null,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: {
            include: {
              variant: {
                include: { menuItem: true },
              },
            },
          },
          table: tableWithGroup,
          mozo: {
            select: { id: true, name: true, role: true },
          },
          customer: {
            select: { id: true, name: true, role: true, isPlus: true },
          },
        },
      });

      ticketed = await syncKitchenTicket(tx, newOrder.id, { isNew: true });
      return newOrder;
    });

    // Send real-time Socket notification to kitchen and cashiers
    const io = req.app.get("io");
    if (ticketed) announceTickets(io, restaurant.id);
    if ("appended" in order) {
      // Platos sumados a la cuenta abierta de la mesa: cocina, caja y mesas refrescan ese pedido
      if (io) {
        const { paymentReceipt: _receipt, appended: _a, ...lightOrder } = order;
        io.to(`restaurant-${restaurant.id}`).to(`order-${order.id}`).emit("order-status-updated", hideDeliveryPin(lightOrder));
        // Cocina suena: hay platos nuevos en una cuenta que ya estaba en preparacion (18 dic)
        if (order.status !== OrderStatus.PENDING) io.to(`restaurant-${restaurant.id}`).emit("kitchen-items-added", { orderId: order.id });
      }
      const { paymentReceipt: _r, appended: _b, ...safeOrder } = order;
      return res.status(200).json({
        success: true,
        appended: true,
        message: "Agregamos los platos a la cuenta de tu mesa.",
        order: hideDeliveryPin(safeOrder),
        statusToken: tableOrderToken(order.id),
      });
    }
    if (io) {
      notifyDeliveryBoard(io);
      // The receipt is a heavy picture: the screens ask for it when they open the order
      const { paymentReceipt: _receipt, ...lightOrder } = order;
      io.to(`restaurant-${restaurant.id}`).emit("new-order", { ...hideDeliveryPin(lightOrder), hasReceipt: !!_receipt });
      console.log(`[Socket] Emitted public new-order for restaurant-${restaurant.id}`);
    }

    // Prepaid orders: the shipping is not part of what the restaurant received
    const shippingToDriver = isPrepaidOrder(order) && order.shippingPaidToDriver ? order.shippingCost : 0;
    // Disparar notificaciones por correo (Cliente & Restaurante)
    (async () => {
      try {
        // Notificar al cliente si tenemos su email
        // Solo al correo de la cuenta: nunca a una direccion que mande el navegador
        const targetEmail = customerId ? (await prisma.user.findUnique({ where: { id: customerId }, select: { email: true } }))?.email : null;
        if (targetEmail) {
          NotificationService.notifyOrderCreated(
            { id: order.id, total: order.total, shippingToDriver, deliveryAddress: order.deliveryAddress, restaurant: { name: restaurant.name } },
            { id: customerId || undefined, name: order.customerName, email: targetEmail }
          ).catch((e) => console.warn("[Email] Error customer order created:", e));
        }

        // Notificar al dueño del restaurante
        const owner = await findContact(restaurant.id);
        if (owner && owner.email) {
          NotificationService.notifyRestaurantNewOrder(
            { id: restaurant.id, name: restaurant.name },
            owner,
            { id: order.id, total: order.total, shippingToDriver, type: order.type, customerName: order.customerName }
          ).catch((e) => console.warn("[Email] Error restaurant new order:", e));
        }
      } catch (err) {
        console.warn("[Email] Error dispatching order creation emails:", err);
      }
    })();

    // A table order (QR) gets a key to follow it from the same phone, even without an account
    const statusToken = order.type === OrderType.DINE_IN ? tableOrderToken(order.id) : undefined;
    return res.status(201).json({ success: true, message: "Public order created successfully", order, statusToken });
  } catch (error: any) {
    releaseOrderKey(orderKey);
    if (error instanceof OrderLockedError) {
      return res.status(409).json({ success: false, code: "ORDER_LOCKED", message: error.message });
    }
    if (error instanceof PriceChangedError) {
      return res.status(409).json({
        success: false,
        priceChanged: true,
        newTotal: error.total,
        message: `El precio cambió: el total ahora es $${error.total.toFixed(2)}. Revisa tu pedido y confírmalo otra vez.`,
      });
    }
    if (error instanceof AdultsOnlyError) {
      return res.status(400).json({ success: false, code: "ADULTS_ONLY", message: error.message });
    }
    // Database errors carry table names and file paths: the customer only gets a plain message
    const isDatabaseError =
      error instanceof Prisma.PrismaClientKnownRequestError ||
      error instanceof Prisma.PrismaClientValidationError ||
      error instanceof Prisma.PrismaClientUnknownRequestError;
    if (isDatabaseError) {
      console.error("[Public order] database error:", error.message);
      return res.status(400).json({ success: false, message: "No pudimos guardar tu pedido. Revisa los datos e inténtalo otra vez." });
    }
    return res.status(400).json({ success: false, message: error.message || "Failed to create order" });
  }
}

const TABLE_KEY_MESSAGE = "Escanea otra vez el código QR de tu mesa. Si no funciona, avisa al mesero.";

// Last call of each table, so a table waits the time its restaurant chose before calling again.
// In memory: it resets on restart, which only means one extra call is let through
const lastTableCalls = new Map<string, number>();
const MAX_TRACKED_TABLE_CALLS = 20000;

function getCallWaitSeconds(key: string, waitMinutes: number, now = Date.now()) {
  const last = lastTableCalls.get(key);
  if (!last || waitMinutes <= 0) return 0;
  return Math.max(0, Math.ceil((last + waitMinutes * 60000 - now) / 1000));
}

function rememberTableCall(key: string, now = Date.now()) {
  if (lastTableCalls.size >= MAX_TRACKED_TABLE_CALLS) {
    const oldest = lastTableCalls.keys().next().value;
    if (oldest !== undefined) lastTableCalls.delete(oldest);
  }
  lastTableCalls.delete(key);
  lastTableCalls.set(key, now);
}

export async function callWaiterFromTable(req: Request, res: Response, next: NextFunction) {
  try {
    const { slug } = req.params;
    const { tableId, action } = req.body; // action: "CALL" | "BILL"

    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: slug.toLowerCase().trim(), ...PUBLIC_RESTAURANT },
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurante no encontrado" });
    }

    const parsedTableId = parseInt(tableId, 10);
    if (isNaN(parsedTableId)) {
      return res.status(400).json({ success: false, message: "ID de mesa inválido" });
    }

    const table = await prisma.table.findFirst({
      where: { id: parsedTableId, diningArea: { restaurantId: restaurant.id } },
      include: { diningArea: true },
    });

    if (!table) {
      return res.status(404).json({ success: false, message: "Mesa no encontrada en este restaurante" });
    }

    if (!(await isTableQrKey(table.id, req.body.tableKey))) {
      return res.status(403).json({ success: false, code: "TABLE_KEY", message: TABLE_KEY_MESSAGE });
    }

    const isBill = action === "BILL";
    if (!isBill && !restaurant.waiterCallEnabled) {
      return res.status(400).json({ success: false, message: "Este restaurante no tiene activado el llamado al mesero." });
    }

    const callKey = `${restaurant.id}:${table.id}:${isBill ? "BILL" : "CALL"}`;
    // The bill can be asked again sooner: 2 minutes at most
    const waitSeconds = getCallWaitSeconds(callKey, isBill ? Math.min(2, restaurant.waiterCallWaitMin) : restaurant.waiterCallWaitMin);
    if (waitSeconds > 0) {
      const minutes = Math.ceil(waitSeconds / 60);
      res.setHeader("Retry-After", String(waitSeconds));
      return res.status(429).json({
        success: false,
        retryAfterSeconds: waitSeconds,
        message: isBill
          ? `Ya pediste la cuenta. Podrás volver a pedirla en ${minutes} min.`
          : `Ya avisamos al mesero. Podrás volver a llamar en ${minutes} min.`,
      });
    }
    rememberTableCall(callKey);

    const notifType = isBill ? "BILL" : "CALL_WAITER";
    const title = isBill ? " ¡Solicitud de Cuenta!" : " ¡Llamado de Mesa!";
    const message = isBill
      ? `La Mesa ${table.number} (${table.diningArea.name}) está solicitando la cuenta para pagar.`
      : `La Mesa ${table.number} (${table.diningArea.name}) solicita la atención de un mesero.`;

    const io = req.app.get("io");
    if (io) {
      io.to(`restaurant-${restaurant.id}`).emit("waiter-order-notification", {
        type: notifType,
        tableId: table.id,
        tableNumber: String(table.number),
        tableName: `Mesa ${table.number}`,
        title,
        message,
        restaurantId: restaurant.id,
        timestamp: new Date().toISOString(),
      });
      console.log(`[Socket] Emitted ${notifType} for restaurant-${restaurant.id}, table ${table.number}`);
    }

    return res.status(200).json({
      success: true,
      message: isBill ? "Solicitud de cuenta enviada a caja" : "Llamado enviado al personal de servicio",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Resuelve cualquier enlace de Google Maps (incluyendo links acortados como https://maps.app.goo.gl/...)
 * e infiere las coordenadas geográficas exactas (latitud, longitud y nombre del local).
 */
export async function resolveMapsUrl(req: Request, res: Response, next: NextFunction) {
  try {
    const { url } = req.body;
    if (!url || typeof url !== "string") {
      return res.status(400).json({ success: false, message: "El campo url es requerido." });
    }

    const trimmedUrl = url.trim();

    // 1. Extraer URL de iframe si el usuario pegó el código embed completo
    const iframeMatch = trimmedUrl.match(/src="([^"]+)"/i);
    const candidateUrl = iframeMatch ? iframeMatch[1] : trimmedUrl;

    if (!isGoogleMapsLink(candidateUrl)) {
      return res.status(400).json({ success: false, message: "Solo se aceptan enlaces de Google Maps." });
    }

    // A. Coordenadas explícitas de lugar en URLs completas: !3d(lat)!4d(lng)
    const placeCoordsMatch = candidateUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (placeCoordsMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(placeCoordsMatch[1]),
        lng: parseFloat(placeCoordsMatch[2]),
        resolvedUrl: candidateUrl,
      });
    }

    // B. Coordenadas de cámara en URLs completas (sin ser acortador): @lat,lng
    if (!candidateUrl.includes("maps.app.goo.gl") && !candidateUrl.includes("goo.gl/maps")) {
      const atMatch = candidateUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (atMatch) {
        return res.status(200).json({
          success: true,
          lat: parseFloat(atMatch[1]),
          lng: parseFloat(atMatch[2]),
          resolvedUrl: candidateUrl,
        });
      }

      const qMatch = candidateUrl.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (qMatch) {
        return res.status(200).json({
          success: true,
          lat: parseFloat(qMatch[1]),
          lng: parseFloat(qMatch[2]),
          resolvedUrl: candidateUrl,
        });
      }
    }

    // 2. Seguir redirección HTTP para links acortados (maps.app.goo.gl, etc.)
    let resolvedUrl = candidateUrl;
    let htmlBody = "";

    try {
      ({ resolvedUrl, htmlBody } = await followMapsLink(candidateUrl));
    } catch (fetchErr: any) {
      console.warn("[resolveMapsUrl] Error siguiendo redirección:", fetchErr.message);
    }

    // Extraer nombre del lugar de la URL si está presente (/place/Nombre+Del+Lugar/...)
    let placeName: string | undefined;
    const placeNameMatch = resolvedUrl.match(/\/place\/([^/@?]+)/);
    if (placeNameMatch) {
      try {
        placeName = decodeURIComponent(placeNameMatch[1].replace(/\+/g, " "));
      } catch (e) {
        placeName = placeNameMatch[1].replace(/\+/g, " ");
      }
    }

    // Prioridad 1: Coordenadas precisas del pin del local !3d(lat)!4d(lng)
    const finalPlaceMatch = resolvedUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (finalPlaceMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(finalPlaceMatch[1]),
        lng: parseFloat(finalPlaceMatch[2]),
        placeName,
        resolvedUrl,
      });
    }

    // Prioridad 2: Coordenadas de cámara @lat,lng
    const finalAtMatch = resolvedUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (finalAtMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(finalAtMatch[1]),
        lng: parseFloat(finalAtMatch[2]),
        placeName,
        resolvedUrl,
      });
    }

    // Prioridad 3: Parámetros q o ll
    const finalQMatch = resolvedUrl.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (finalQMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(finalQMatch[1]),
        lng: parseFloat(finalQMatch[2]),
        placeName,
        resolvedUrl,
      });
    }

    // Prioridad 4: Meta tag center en el HTML retornado por Google
    const metaCenterMatch = htmlBody.match(/center=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i);
    if (metaCenterMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(metaCenterMatch[1]),
        lng: parseFloat(metaCenterMatch[2]),
        placeName,
        resolvedUrl,
      });
    }

    // Prioridad 5: Coordenadas JSON o Schema en el cuerpo
    const geoMatch =
      htmlBody.match(/"latitude":\s*(-?\d+\.\d+)[^}]*"longitude":\s*(-?\d+\.\d+)/i) ||
      htmlBody.match(/\[null,null,(-?\d+\.\d+),(-?\d+\.\d+)\]/);
    if (geoMatch) {
      return res.status(200).json({
        success: true,
        lat: parseFloat(geoMatch[1]),
        lng: parseFloat(geoMatch[2]),
        placeName,
        resolvedUrl,
      });
    }

    return res.status(404).json({
      success: false,
      message: "No se pudieron extraer las coordenadas del enlace de Google Maps proporcionado.",
      resolvedUrl,
    });
  } catch (error) {
    next(error);
  }
}

export async function approveRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "ID de restaurante inválido" });
    }

    // Before anything else: a request of a customer turns that same account into the owner
    const promoted = await promoteApplicant(id);
    if (promoted.error) return res.status(409).json({ success: false, message: promoted.error });
    if (promoted.userId) notifyAccount(req.app.get("io"), promoted.userId);

    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        users: {
          where: { role: "RESTAURANT_OWNER" },
          select: { id: true, name: true, email: true, username: true, phone: true },
        },
      },
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurante no encontrado" });
    }

    const updated = await prisma.restaurant.update({
      where: { id },
      data: {
        status: "APPROVED",
        isActive: true,
        reviewNote: null,
      },
      include: {
        users: {
          select: { id: true, username: true, name: true, role: true, email: true, phone: true, isActive: true },
        },
        issuer: true,
      },
    });

    // Activar al propietario
    await prisma.user.updateMany({
      where: { restaurantId: id, role: "RESTAURANT_OWNER" },
      data: { isActive: true },
    });
    await startRestaurantPlan(id);
    await syncPlanOf(req.app.get("io"), id);

    tellCentral(req, restaurant, "Tu sucursal fue aprobada", `${restaurant.name} ya sale en GoEats.`);

    // Enviar correo de aprobación si el dueño tiene email
    const owner = restaurant.users[0] ?? (await findContact(id));
    if (owner && owner.email) {
      NotificationService.notifyRestaurantApproved(
        { id: restaurant.id, name: restaurant.name },
        { id: owner.id, name: owner.name, email: owner.email }
      ).catch((e) => console.warn("[Email] Error approved restaurant:", e));
    }

    return res.status(200).json({
      success: true,
      message: `Restaurante "${restaurant.name}" aprobado exitosamente. La cuenta del propietario ha sido activada y se ha notificado por correo electrónico.`,
      restaurant: hideRestaurantSecrets(updated),
    });
  } catch (error) {
    next(error);
  }
}

export async function rejectRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "ID de restaurante inválido" });
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < 5) {
      return res.status(400).json({ success: false, message: "Escribe el motivo del rechazo (al menos 5 letras): se le envía al dueño." });
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        applicant: { select: APPLICANT },
        users: {
          where: { role: "RESTAURANT_OWNER" },
          select: { id: true, name: true, email: true, username: true },
        },
      },
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurante no encontrado" });
    }

    const updated = await prisma.restaurant.update({
      where: { id },
      data: {
        status: "REJECTED",
        isActive: false,
        reviewNote: restaurant.parentId ? reason.slice(0, 300) : undefined,
      },
      include: {
        users: {
          select: { id: true, username: true, name: true, role: true, email: true, phone: true, isActive: true },
        },
        applicant: { select: APPLICANT },
        issuer: true,
      },
    });

    // Desactivar al propietario
    await prisma.user.updateMany({
      where: { restaurantId: id, role: "RESTAURANT_OWNER" },
      data: { isActive: false },
    });
    // Who asked for it goes on as a customer, and sees why
    if (restaurant.applicant) {
      await prisma.user.update({ where: { id: restaurant.applicant.id }, data: { requestNote: reason.slice(0, 300) } });
      notifyAccount(req.app.get("io"), restaurant.applicant.id);
    }
    tellCentral(req, restaurant, "Revisa tu sucursal", `${restaurant.name}: ${reason}`.slice(0, 200));
    await syncPlanOf(req.app.get("io"), id);
    await disconnectPlaces(req, id);

    // Enviar correo de rechazo con el motivo
    const owner = restaurant.users[0] ?? restaurant.applicant ?? (await findContact(id));
    if (owner && owner.email) {
      NotificationService.notifyRestaurantRejected(
        { id: restaurant.id, name: restaurant.name },
        { id: owner.id, name: owner.name, email: owner.email },
        reason
      ).catch((e) => console.warn("[Email] Error rejected restaurant:", e));
    }

    return res.status(200).json({
      success: true,
      message: `Restaurante "${restaurant.name}" ha sido rechazado.`,
      restaurant: hideRestaurantSecrets(updated),
    });
  } catch (error) {
    next(error);
  }
}

export async function reviewRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "ID de restaurante inválido" });
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        applicant: { select: APPLICANT },
        users: {
          where: { role: "RESTAURANT_OWNER" },
          select: { id: true, name: true, email: true, username: true },
        },
      },
    });

    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurante no encontrado" });
    }

    const updated = await prisma.restaurant.update({
      where: { id },
      data: {
        status: "UNDER_REVIEW",
        reviewNote: null,
      },
      include: {
        users: {
          select: { id: true, username: true, name: true, role: true, email: true, phone: true, isActive: true },
        },
        applicant: { select: APPLICANT },
        issuer: true,
      },
    });

    const owner = restaurant.users[0] ?? restaurant.applicant ?? (await findContact(id));
    if (owner && owner.email) {
      NotificationService.notifyRestaurantUnderReview(
        { id: restaurant.id, name: restaurant.name },
        { id: owner.id, name: owner.name, email: owner.email }
      ).catch((e) => console.warn("[Email] Error under review restaurant:", e));
    }

    return res.status(200).json({
      success: true,
      message: `Restaurante "${restaurant.name}" puesto en estado En Revisión.`,
      restaurant: hideRestaurantSecrets(updated),
    });
  } catch (error) {
    next(error);
  }
}
