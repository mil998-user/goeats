import { Prisma } from "@prisma/client";

interface NewRestaurant {
  name: string;
  slug: string;
  address?: string | null;
  phone?: string | null;
  applicantId?: number;
  reference?: string | null;
  mapLatitude?: number;
  mapLongitude?: number;
  // A branch starts with the settings and the kitchen areas of its central; its menu comes from there
  branch?: { parentId: number; settings: Partial<Prisma.RestaurantCreateInput>; areas: string[] };
}

// A new restaurant waits for approval with what it needs to start: tables, register, final consumer and kitchen
export async function createPendingRestaurant(tx: Prisma.TransactionClient, { name, slug, address, phone, applicantId, reference, mapLatitude, mapLongitude, branch }: NewRestaurant) {
  const restaurant = await tx.restaurant.create({
    data: {
      ...branch?.settings,
      ...(branch && { parent: { connect: { id: branch.parentId } } }),
      ...(applicantId && { applicant: { connect: { id: applicantId } } }),
      name,
      slug,
      address: address || null,
      phone: phone || null,
      reference,
      mapLatitude,
      mapLongitude,
      status: "PENDING", // Queda pendiente de aprobación por el SuperAdmin
      needsFirstPromo: true,
    },
  });

  // 1. Create Default Dining Area & Tables
  const diningArea = await tx.diningArea.create({
    data: {
      name: "Salón Principal",
      restaurantId: restaurant.id,
    },
  });

  await tx.table.createMany({
    data: [
      { number: "1", capacity: 4, diningAreaId: diningArea.id },
      { number: "2", capacity: 4, diningAreaId: diningArea.id },
      { number: "3", capacity: 4, diningAreaId: diningArea.id },
    ],
  });

  // 2. Create Default Cash Register
  await tx.cashRegister.create({
    data: {
      name: "Caja Principal POS",
      restaurantId: restaurant.id,
      isActive: true,
    },
  });

  // 3. Create Default Client (Consumidor Final)
  await tx.client.create({
    data: {
      name: "CONSUMIDOR FINAL",
      typeId: "07",
      identification: "9999999999999",
      address: "S/N",
      email: "",
      phone: "0999999999",
      restaurantId: restaurant.id,
    },
  });

  // 4. Create Production Areas (Cocina, Bar)
  await tx.productionArea.createMany({
    data: (branch?.areas.length ? branch.areas : ["Cocina", "Bar"]).map((area) => ({ name: area, restaurantId: restaurant.id })),
  });
  if (branch) return restaurant;

  // 5. Create default menu categories
  await tx.menuCategory.create({
    data: {
      name: "General",
      description: "Categoría inicial de platos",
      restaurantId: restaurant.id,
    },
  });
  return restaurant;
}
