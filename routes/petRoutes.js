import express from "express"
import protect from "../middleware/authMiddleware.js"
import { customerOnly } from "../middleware/roleMiddleware.js"
import { getMyPet, updateMyPet } from "../controllers/petController.js"

const router = express.Router()

router.get("/", protect, customerOnly, getMyPet)
router.put("/", protect, customerOnly, updateMyPet)

export default router
