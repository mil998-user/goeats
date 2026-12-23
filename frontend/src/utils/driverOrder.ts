import type { DriverMoney } from "./orderMoney";

export interface DriverOrder {
  id: number;
  customerName: string;
  deliveryAddress: string;
  deliveryPhone?: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  driverLat?: number | null;
  driverLng?: number | null;
  shippingCost: number;
  total: number;
  comments: string | null;
  status: string;
  deliveryObservation: string | null;
  paymentMethodString?: string;
  requiresPin?: boolean;
  pickedUpAt?: string | null;
  financialBreakdown?: DriverMoney;
  dispatch?: {
    distanceKm: number | null;
    nearby: boolean;
    openToAll: boolean;
  };
  restaurant: {
    id: number;
    name: string;
    address: string | null;
    phone: string | null;
    mapLatitude?: number | null;
    mapLongitude?: number | null;
  };
  items: Array<{
    id: number;
    quantity: number;
    price: number;
    choices?: string | null;
    variant: { name: string; menuItem: { name: string } };
  }>;
}

// The map is only drawn with real points: a missing one is never replaced by a guess
export const hasRoutePoints = (order: DriverOrder) =>
  order.restaurant.mapLatitude != null && order.restaurant.mapLongitude != null && order.deliveryLat != null && order.deliveryLng != null;

// Opens the navigation app from where the driver is. Without a map point it searches the written address
export function navigationLinks(lat?: number | null, lng?: number | null, address?: string | null) {
  const hasPoint = lat != null && lng != null;
  if (!hasPoint && !address) return null;
  const place = hasPoint ? `${lat},${lng}` : `${address}, Loja, Ecuador`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}&travelmode=driving`,
    waze: hasPoint ? `https://waze.com/ul?ll=${place}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes`,
  };
}
