import asyncHandler from "express-async-handler"
import mongoose from "mongoose"
import Reservation from "../models/Reservation.js"
import Review from "../models/Review.js"
import Coupon from "../models/Coupon.js"
import User from "../models/User.js"
import { countLifetimeStamps, lifetimeStampTotals } from "../utils/lifetimeStamps.js"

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

// mood: how long ago the visitor finished a visit at any stall
// DAY is one "day" in milliseconds. For the demo set it to 60 * 1000 (one minute)
const DAY = 24 * 60 * 60 * 1000
const HAPPY_UNTIL = 3 // up to 3 days: happy
const SLEEPY_FROM = 8 // 8 days or more: sleepy (in between: normal)

const MAX_NAME = 12
const LEADERBOARD_PAGE_SIZE = 10
const NOT_COUNTED = ["cancelled", "declined"]

// the numbers behind the goals
const getStats = async (userId, stampTotal) => {
    const [stamps, shops, reviews, preorder, coupons, reservations] = await Promise.all([
        stampTotal ?? countLifetimeStamps(userId),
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

// happy / normal / sleepy. Somebody who never visited stays normal
const getMood = async (userId) => {
    const last = await Reservation.findOne({ user: userId, status: "completed" })
        .sort({ updatedAt: -1 })
        .select("updatedAt")
    if (!last) return "normal"

    const days = (Date.now() - new Date(last.updatedAt).getTime()) / DAY
    if (days <= HAPPY_UNTIL) return "happy"
    if (days >= SLEEPY_FROM) return "sleepy"
    return "normal"
}

const buildPet = async (user, stampTotal) => {
    const [stats, mood] = await Promise.all([getStats(user._id, stampTotal), getMood(user._id)])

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
        mood: stage === "egg" ? "normal" : mood, // an egg has no mood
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

const petLook = ({ name, gender, outfit, stage, mood }) => ({ name, gender, outfit, stage, mood })

const CUSTOMER_FIELDS = { name: 1, profileImage: 1, petName: 1, petGender: 1, petOutfit: 1 }

const customerCard = async (customer, stampTotal) => {
    const pet = await buildPet(customer, stampTotal)
    return {
        id: customer._id,
        name: customer.name,
        profileImage: customer.profileImage || "",
        mascot: petLook(pet),
        stamps: pet.stamps,
    }
}

const getStampLeaderboard = asyncHandler(async (req, res) => {
    const userId = req.user._id
    const { cursor } = req.query
    const pageStages = []

    if (cursor !== undefined) {
        const match = typeof cursor === "string" && /^([1-9]\d*):([a-f0-9]{24})$/i.exec(cursor)
        const stamps = Number(match?.[1])
        if (!Number.isSafeInteger(stamps)) {
            res.status(400)
            throw new Error("Invalid leaderboard cursor")
        }

        const id = new mongoose.Types.ObjectId(match[2])
        pageStages.push({ $match: { $or: [{ stamps: { $lt: stamps } }, { stamps, _id: { $gt: id } }] } })
    }

    const [ranking] = await Reservation.aggregate([
        ...lifetimeStampTotals(),
        { $lookup: {
            from: User.collection.name,
            localField: "_id",
            foreignField: "_id",
            pipeline: [
                { $match: { role: "customer" } },
                { $project: CUSTOMER_FIELDS },
            ],
            as: "customer",
        } },
        { $unwind: "$customer" },
        { $setWindowFields: { sortBy: { stamps: -1 }, output: { rank: { $rank: {} } } } },
        { $facet: {
            leaders: [...pageStages, { $sort: { stamps: -1, _id: 1 } }, { $limit: LEADERBOARD_PAGE_SIZE + 1 }],
            mine: [{ $match: { _id: userId } }],
        } },
    ])

    const page = ranking.leaders.slice(0, LEADERBOARD_PAGE_SIZE)
    const last = page.at(-1)
    const nextCursor = ranking.leaders.length > LEADERBOARD_PAGE_SIZE ? `${last.stamps}:${last._id}` : null
    const leaders = await Promise.all(page.map(async ({ customer, stamps, rank }) => ({
        ...await customerCard(customer, stamps),
        rank,
    })))
    const myResult = ranking.mine[0]
    const me = leaders.find((entry) => entry.id.equals(userId)) ?? {
        ...await customerCard(req.user, myResult?.stamps ?? 0),
        rank: myResult?.rank ?? null,
    }

    res.status(200).json({ leaders, me, nextCursor })
})

const getCustomerProfile = asyncHandler(async (req, res) => {
    const { id } = req.params
    const customer = mongoose.isObjectIdOrHexString(id)
        ? await User.findOne({ _id: id, role: "customer" }).select(CUSTOMER_FIELDS)
        : null

    if (!customer) {
        res.status(404)
        throw new Error("Customer not found")
    }

    res.status(200).json(await customerCard(customer))
})

// anybody who is logged in: the look of some visitors' mascots (for reviews, tickets, owner lists)
const getLooks = asyncHandler(async (req, res) => {
    const ids = [
        ...new Set(
            String(req.query.ids || "")
                .split(",")
                .map((id) => id.trim())
                .filter((id) => mongoose.isValidObjectId(id))
        ),
    ].slice(0, 30)

    const users = await User.find({ _id: { $in: ids }, role: "customer" }).select(
        "petName petGender petOutfit profileImage"
    )

    const looks = {}
    await Promise.all(
        users.map(async (u) => {
            const p = await buildPet(u)
            looks[u._id] = {
                ...petLook(p),
                profileImage: u.profileImage || "",
            }
        })
    )

    res.status(200).json(looks)
})

export { getMyPet, updateMyPet, getLooks, getStampLeaderboard, getCustomerProfile }
