import express from "express"
import { getCrowd } from "../controllers/crowdController.js"

const router = express.Router()

router.get("/", getCrowd)

export default router
