// Special characters are escaped with a backslash in the Wi-Fi QR format
const escapeWifi = (value: string) => value.replace(/([\\;,:"])/g, "\\$1");

// Text of a QR that joins the Wi-Fi when the camera reads it
export const getWifiQrText = (ssid: string, password?: string | null) =>
  password ? `WIFI:T:WPA;S:${escapeWifi(ssid.trim())};P:${escapeWifi(password)};;` : `WIFI:T:nopass;S:${escapeWifi(ssid.trim())};;`;
