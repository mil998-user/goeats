import { createContext, useContext } from "react";
import type { PrintingInfo } from "../utils/printStation";

interface PrintingContextType {
  info: PrintingInfo | null; // null until it is known, or outside a restaurant
  usesTickets: boolean;
  isStation: boolean; // this device prints the kitchen tickets
  auto: boolean;
  setAuto: (on: boolean) => void;
  reload: () => Promise<void>;
  printNext: () => Promise<void>;
  printJob: (id: number) => Promise<boolean>;
  finishJob: (id: number, told?: boolean) => Promise<void>;
  copyOrder: (orderId: number) => Promise<void>;
}

const nothing = async () => undefined;
export const PrintingContext = createContext<PrintingContextType>({
  info: null, usesTickets: false, isStation: false, auto: false, setAuto: () => undefined, reload: nothing, printNext: nothing,
  printJob: async () => false, finishJob: nothing, copyOrder: nothing,
});

export const usePrinting = () => useContext(PrintingContext);
