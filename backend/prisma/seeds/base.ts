import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const DOCUMENT_TYPES = [
  { name: "FACTURA", code: "01" },
  { name: "NOTA DE VENTA", code: "02" },
  { name: "LIQUIDACION DE COMPRA", code: "03" },
  { name: "TICKET", code: "09" },
];
const UNITS = ["Unidad", "Kilo", "Gramo", "Litro", "Mililitro", "Libra", "Onza"];
const SUPPLY_CATEGORIES = ["Abarrotes", "Bebidas", "Carnes", "Verduras", "Lácteos", "Especias", "Otros"];
const FOOD_CATEGORIES = [
  { name: "Pollo", description: "Pollo frito, asado y crujiente" },
  { name: "Hamburguesas", description: "Hamburguesas a la parrilla y smash" },
  { name: "Pizza", description: "Pizzas artesanales y al horno" },
  { name: "Sushi", description: "Rolls de sushi y cocina japonesa" },
  { name: "Mexicana", description: "Tacos, burritos y quesadillas" },
  { name: "Saludable", description: "Ensaladas, bowls y comida fitness" },
  { name: "Postres", description: "Tortas, helados y repostería" },
  { name: "China", description: "Chifa, arroz relleno y tallarines" },
  { name: "BBQ", description: "Parrilladas y cortes de carne" },
  { name: "Comida rápida", description: "Combos rápidos y snacks" },
  { name: "Italiana", description: "Pastas y especialidades italianas" },
  { name: "Sandwiches", description: "Sándwiches y bocadillos calientes" },
  { name: "Bebidas", description: "Refrescos, cafés y batidos" },
];

// What every database needs to work, also the real one: no accounts and no sample restaurants.
// It can run again without repeating anything. Returns the id of each food category by its name
export async function seedBase(prisma: PrismaClient) {
  for (const [index, type] of DOCUMENT_TYPES.entries()) {
    await prisma.documentType.upsert({ where: { id: index + 1 }, update: type, create: { id: index + 1, ...type } });
  }
  for (const [index, name] of UNITS.entries()) {
    await prisma.unitOfMeasure.upsert({ where: { id: index + 1 }, update: { name }, create: { id: index + 1, name } });
  }
  for (const [index, name] of SUPPLY_CATEGORIES.entries()) {
    await prisma.supplyCategory.upsert({ where: { id: index + 1 }, update: { name }, create: { id: index + 1, name } });
  }
  const foodIds: Record<string, number> = {};
  for (const data of FOOD_CATEGORIES) {
    const found = await prisma.saaSCategory.findFirst({ where: { name: data.name } });
    foodIds[data.name] = (found ?? (await prisma.saaSCategory.create({ data }))).id;
  }
  return foodIds;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedBase(prisma)
    .then(() => console.log("Listo: comprobantes, unidades y categorías. No se creó ninguna cuenta ni restaurante."))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
