import express from "express"
import protect from "../middleware/authMiddleware.js"
import { customerOnly } from "../middleware/roleMiddleware.js"
import { getMyPet, updateMyPet, getLooks, getStampLeaderboard, getCustomerProfile } from "../controllers/petController.js"

const router = express.Router()

router.get("/looks", protect, getLooks)
router.get("/leaderboard", protect, customerOnly, getStampLeaderboard)
router.get("/customers/:id", protect, customerOnly, getCustomerProfile)
router.get("/", protect, customerOnly, getMyPet)
router.put("/", protect, customerOnly, updateMyPet)

export default router
