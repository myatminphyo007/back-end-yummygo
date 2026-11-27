import asyncHandler from "express-async-handler"
import Reservation from "../models/Reservation.js"

// how many reservations make a shop "normal" or "busy" today
const NORMAL_FROM = 3
const BUSY_FROM = 6

// today's date as YYYY-MM-DD in Japan time (reservations store date as a string)
const todayInJapan = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date())

const levelOf = (count) => {
    if (count >= BUSY_FROM) return "busy"
    if (count >= NORMAL_FROM) return "normal"
    return "quiet"
}

// anyone: crowd level of every shop, based on today's active reservations
// answer looks like: { "<shopId>": { count: 4, level: "normal" }, ... }
const getCrowd = asyncHandler(async (req, res) => {
    const rows = await Reservation.aggregate([
        {
            $match: {
                date: todayInJapan(),
                status: { $in: ["pending", "approved", "offered"] },
            },
        },
        { $group: { _id: "$shop", count: { $sum: 1 } } },
    ])

    const result = {}
    for (const r of rows) {
        result[r._id.toString()] = { count: r.count, level: levelOf(r.count) }
    }
    res.status(200).json(result)
})

export { getCrowd }
