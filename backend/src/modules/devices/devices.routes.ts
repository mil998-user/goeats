import { NextFunction, Request, Response, Router } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { limitRequests } from "../../utils/rateLimit";
import { closeDevices, listDevices, setPushToken } from "./devices.service";
import { sendTestNotice } from "../push/notices.service";
import { getWebPushConfig, pushReady } from "../push/pushSender";

const router = Router();
router.use(authMiddleware);

const handle = (run: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => run(req, res).catch(next);
const SIGN_IN_AGAIN = "Cierra sesión y vuelve a entrar para activar los avisos en este aparato.";

router.get("/", handle(async (req, res) => res.json({ success: true, devices: await listDevices(req.user!.userId, req.user!.deviceId) })));

// What the browser needs to ask for its address. These values are public by design
router.get("/push", handle(async (_req, res) => res.json({ success: true, ready: pushReady(), web: getWebPushConfig() })));

router.put("/push", handle(async (req, res) => {
  const { pushToken } = req.body;
  if (pushToken !== null && (typeof pushToken !== "string" || !/^[\w:.-]{20,512}$/.test(pushToken))) {
    return res.status(400).json({ success: false, message: "No se pudo activar los avisos en este aparato." });
  }
  if (!req.user!.deviceId) return res.status(409).json({ success: false, message: SIGN_IN_AGAIN });
  await setPushToken(req.user!.deviceId, pushToken);
  return res.json({ success: true });
}));

const limitTests = limitRequests(10, 10 * 60 * 1000, "Ya probaste varias veces. Espera unos minutos.", (req) => String(req.user!.userId));
router.post("/push/test", limitTests, handle(async (req, res) => {
  if (!pushReady()) return res.status(503).json({ success: false, message: "GoEats todavía no tiene activado el envío de avisos." });
  const id = req.user!.deviceId ? await sendTestNotice(req.user!.deviceId) : null;
  if (!id) return res.status(409).json({ success: false, message: "Primero activa los avisos en este aparato." });
  return res.status(201).json({ success: true, id });
}));

router.delete("/:id", handle(async (req, res) => {
  const id = Number(req.params.id);
  const closed = Number.isInteger(id) ? await closeDevices(req.app.get("io"), { userId: req.user!.userId, id }) : 0;
  if (closed === 0) return res.status(404).json({ success: false, message: "Ese aparato ya no está abierto." });
  return res.json({ success: true });
}));

export default router;
