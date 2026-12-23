export interface GroupedTable {
  id?: number;
  number: string;
  joinedToId?: number | null;
  joinedTables?: { id: number; number: string }[];
}

// Numbers of a table and those joined to it: ["4"] or ["4", "5", "6"]
export const groupNumbers = (table: GroupedTable) =>
  [table, ...(table.joinedTables ?? [])].map((t) => t.number).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

// "Mesa 4", or "Mesas 4 + 5 + 6" when they are joined (same rule as backend/src/utils/tables.ts)
export function tableName(table: GroupedTable) {
  const numbers = groupNumbers(table);
  return numbers.length > 1 ? `Mesas ${numbers.join(" + ")}` : `Mesa ${numbers[0]}`;
}

// The table that holds the bill: the main one of its group, or itself
export const mainTableOf = <T extends GroupedTable>(table: T, all: T[]): T => all.find((t) => t.id === table.joinedToId) ?? table;
