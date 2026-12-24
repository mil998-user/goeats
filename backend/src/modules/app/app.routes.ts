import { Router } from "express";

const router = Router();
const versionOf = (value: string | undefined) => (value && /^\d+\.\d+\.\d+$/.test(value.trim()) ? value.trim() : "1.0.0");

// Below `minimum` the app asks to update before going on
router.get("/version", (_req, res) => {
  const minimum = versionOf(process.env.APP_MINIMUM_VERSION);
  res.json({ success: true, minimum, latest: versionOf(process.env.APP_LATEST_VERSION || minimum) });
});

export default router;
