import asyncHandler from "express-async-handler"
import Reservation from "../models/Reservation.js"
import Shop from "../models/Shop.js"
import User from "../models/User.js"

// how many stamps each growth stage needs (change the numbers here)
const STAGES = [
    { key: "egg", from: 0 },
    { key: "baby", from: 1 },
    { key: "kid", from: 2 },
    { key: "adult", from: 4 },
]

// how many stamps each outfit needs
const OUTFITS = [
    { key: "spring", from: 4 },
    { key: "summer", from: 6 },
    { key: "autumn", from: 8 },
    { key: "winter", from: 10 },
]

const MAX_NAME = 12

// one stamp = one finished visit at a stall that has a stamp rally
const countStamps = async (userId) => {
    const stalls = await Shop.find({ stampRally: true }).select("_id")
    if (stalls.length === 0) return 0

    return Reservation.countDocuments({
        user: userId,
        status: "completed",
        shop: { $in: stalls.map((s) => s._id) },
    })
}

const buildPet = async (user) => {
    const stamps = await countStamps(user._id)

    let stageIndex = 0
    STAGES.forEach((s, i) => {
        if (stamps >= s.from) stageIndex = i
    })

    const unlocked = OUTFITS.filter((o) => stamps >= o.from).map((o) => o.key)

    // the next goal: the next stage, then the next outfit
    let next = null
    if (stageIndex < STAGES.length - 1) {
        const n = STAGES[stageIndex + 1]
        next = { type: "stage", key: n.key, at: n.from }
    } else {
        const o = OUTFITS.find((x) => stamps < x.from)
        if (o) next = { type: "outfit", key: o.key, at: o.from }
    }

    return {
        name: user.petName || "",
        outfit: unlocked.includes(user.petOutfit) ? user.petOutfit : "",
        stamps,
        stage: STAGES[stageIndex].key,
        stageIndex,
        unlocked,
        next,
        outfits: OUTFITS,
    }
}

// customer: my mascot
const getMyPet = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
    res.status(200).json(await buildPet(user))
})

// customer: name my mascot and/or choose its outfit
const updateMyPet = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
    const { name, outfit } = req.body

    if (name !== undefined) {
        const clean = [...String(name).trim()].slice(0, MAX_NAME).join("")
        if (!clean) {
            res.status(400)
            throw new Error("Please give your mascot a name")
        }
        user.petName = clean
    }

    if (outfit !== undefined) {
        if (outfit !== "") {
            const wanted = OUTFITS.find((o) => o.key === outfit)
            if (!wanted) {
                res.status(400)
                throw new Error("Unknown outfit")
            }
            const stamps = await countStamps(user._id)
            if (stamps < wanted.from) {
                res.status(400)
                throw new Error("This outfit is still locked")
            }
        }
        user.petOutfit = outfit
    }

    await user.save()
    res.status(200).json(await buildPet(user))
})

export { getMyPet, updateMyPet }
