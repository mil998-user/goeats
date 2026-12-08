import { Request, Response, NextFunction } from "express";

export interface CustomError extends Error {
  statusCode?: number;
}

export function errorHandler(
  err: CustomError,
  req: Request,
  res: Response,
  next: NextFunction
) {
  // Two requests saving the same unique value at once: the second one gets a clear answer
  if ((err as any).code === "P2002") {
    return res.status(409).json({ success: false, message: "Ese dato ya está registrado en otra cuenta." });
  }

  // Body too big or not valid JSON: a clear answer instead of the English message
  if ((err as any).type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Lo que enviaste es demasiado grande. Si es una imagen, usa una más liviana." });
  }
  if ((err as any).type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Los datos enviados no son válidos." });
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";

  console.error(`[Error] ${req.method} ${req.url} - Status ${statusCode} - Message: ${message}`);
  if (err.stack) {
    console.error(err.stack);
  }

  res.status(statusCode).json({
    success: false,
    // Internal details stay in the server log
    message: statusCode >= 500 && process.env.NODE_ENV !== "development" ? "Error interno del servidor" : message,
    stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
}
