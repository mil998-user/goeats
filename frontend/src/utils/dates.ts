const ZONE = "America/Guayaquil";

export const showDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });
export const showDateTime = (value: string) => new Date(value).toLocaleString("es-EC", { timeZone: ZONE, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// A day without time (a due date) is saved as midnight UTC: in Ecuador's time it would show the day before
export const showDay = (value: string) => new Date(value).toLocaleDateString("es-EC", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: ZONE });
// It is overdue from the day after, not during the due day
export const isPastDay = (value: string, todayText = today()) => value.slice(0, 10) < todayText;
