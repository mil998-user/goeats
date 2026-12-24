import { Router } from "express";
import { getPromoDishes, getTerms } from "./site.controller";

const router = Router();
router.get("/promos", getPromoDishes);
router.get("/terms", getTerms);

export default router;
