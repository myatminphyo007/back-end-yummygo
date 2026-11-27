import asyncHandler from "express-async-handler"
import Reservation from "../models/Reservation.js"
import Shop from "../models/Shop.js"
import Review from "../models/Review.js"
import Coupon from "../models/Coupon.js"
import User from "../models/User.js"

// how many stamps each growth stage needs (change the numbers here)
const STAGES = [
    { key: "egg", from: 0 },
    { key: "baby", from: 1 },
    { key: "kid", from: 2 },
    { key: "adult", from: 4 },
]

// every outfit has one goal: `stat` is what is counted, `need` is how many
// stats: stamps | shops | reviews | preorder | coupons | reservations
const OUTFITS = [
    { key: "spring", stat: "stamps", need: 4 },
    { key: "summer", stat: "stamps", need: 6 },
    { key: "autumn", stat: "stamps", need: 8 },
    { key: "winter", stat: "stamps", need: 10 },
    { key: "happi", stat: "shops", need: 3 }, // visit 3 different stalls
    { key: "graduation", stat: "reviews", need: 3 }, // write 3 reviews
    { key: "witch", stat: "preorder", need: 1 }, // reserve with a food pre-order
    { key: "santa", stat: "coupons", need: 1 }, // fill a stamp card, get a free coupon
    { key: "kimono", stat: "reservations", need: 5 }, // make 5 reservations
]

const MAX_NAME = 12
const NOT_COUNTED = ["cancelled", "declined"]

// the numbers behind the goals
const getStats = async (userId) => {
    const stalls = await Shop.find({ stampRally: true }).select("_id")

    const [stamps, shops, reviews, preorder, coupons, reservations] = await Promise.all([
        // one stamp = one finished visit at a stall with a stamp rally
        stalls.length === 0
            ? 0
            : Reservation.countDocuments({
                  user: userId,
                  status: "completed",
                  shop: { $in: stalls.map((s) => s._id) },
              }),
        // different stalls the visitor really went to
        Reservation.distinct("shop", { user: userId, status: "completed" }).then((a) => a.length),
        Review.countDocuments({ user: userId }),
        Reservation.countDocuments({
            user: userId,
            status: { $nin: NOT_COUNTED },
            "items.0": { $exists: true },
        }),
        Coupon.countDocuments({ user: userId }),
        Reservation.countDocuments({ user: userId, status: { $nin: NOT_COUNTED } }),
    ])

    return { stamps, shops, reviews, preorder, coupons, reservations }
}

const buildPet = async (user) => {
    const stats = await getStats(user._id)

    let stageIndex = 0
    STAGES.forEach((s, i) => {
        if (stats.stamps >= s.from) stageIndex = i
    })
    const stage = STAGES[stageIndex].key

    const outfits = OUTFITS.map((o) => ({
        key: o.key,
        stat: o.stat,
        need: o.need,
        have: Math.min(stats[o.stat], o.need),
        unlocked: stats[o.stat] >= o.need,
    }))
    const unlockedKeys = outfits.filter((o) => o.unlocked).map((o) => o.key)

    // the next growth stage (after adult there is none)
    let next = null
    if (stageIndex < STAGES.length - 1) {
        const n = STAGES[stageIndex + 1]
        next = { key: n.key, at: n.from }
    }

    // an outfit is only worn by a grown-up that has a gender
    const canWear = stage === "adult" && !!user.petGender

    return {
        name: user.petName || "",
        gender: user.petGender || "",
        outfit: canWear && unlockedKeys.includes(user.petOutfit) ? user.petOutfit : "",
        stamps: stats.stamps,
        stage,
        stageIndex,
        next,
        outfits,
        unlockedKeys,
    }
}

// customer: my mascot
const getMyPet = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
    res.status(200).json(await buildPet(user))
})

// customer: name my mascot, choose boy or girl, and choose its outfit
const updateMyPet = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
    const { name, gender, outfit } = req.body

    if (name !== undefined) {
        const clean = [...String(name).trim()].slice(0, MAX_NAME).join("")
        if (!clean) {
            res.status(400)
            throw new Error("Please give your mascot a name")
        }
        user.petName = clean
    }

    if (gender !== undefined || outfit !== undefined) {
        const current = await buildPet(user)

        if (gender !== undefined) {
            if (!["boy", "girl"].includes(gender)) {
                res.status(400)
                throw new Error("Please choose boy or girl")
            }
            if (current.stage !== "adult") {
                res.status(400)
                throw new Error("Your mascot is not grown up yet")
            }
            user.petGender = gender
        }

        if (outfit !== undefined) {
            if (outfit !== "") {
                const wanted = current.outfits.find((o) => o.key === outfit)
                if (!wanted) {
                    res.status(400)
                    throw new Error("Unknown outfit")
                }
                if (!wanted.unlocked) {
                    res.status(400)
                    throw new Error("This outfit is still locked")
                }
                if (current.stage !== "adult" || !(user.petGender || gender)) {
                    res.status(400)
                    throw new Error("Grow up and choose boy or girl first")
                }
            }
            user.petOutfit = outfit
        }
    }

    await user.save()
    res.status(200).json(await buildPet(user))
})

export { getMyPet, updateMyPet }
