import ArchivedStamp from "../models/ArchivedStamp.js"
import Reservation from "../models/Reservation.js"
import Shop from "../models/Shop.js"

export const backfillLifetimeStamps = async () => {
    const legacy = { status: "completed", stampEarned: { $exists: false } }
    if (!(await Reservation.exists(legacy))) return

    // Older reservations only recorded completion. Apply the old stamp rule once.
    const shops = await Shop.distinct("_id", { stampRally: true })
    await Reservation.updateMany({ ...legacy, shop: { $in: shops } }, { stampEarned: true })
    await Reservation.updateMany(legacy, { stampEarned: false })
}

export const deleteShopReservations = async (shop) => {
    await Reservation.deleteMany({ shop, stampEarned: { $ne: true } })
    await Reservation.find({ shop, stampEarned: true }).select("user").lean().cursor()
        .eachAsync(async (awards) => {
            await ArchivedStamp.bulkWrite(awards.map(({ _id, user }) => ({
                updateOne: { filter: { _id }, update: { $setOnInsert: { user } }, upsert: true },
            })))
            await Reservation.deleteMany({ _id: { $in: awards.map((award) => award._id) } })
        }, { batchSize: 100 })
}

export const lifetimeStampTotals = (user) => {
    const byUser = user ? { user } : {}

    return [
        { $match: { ...byUser, stampEarned: true } },
        { $project: { user: 1 } },
        { $unionWith: {
            coll: ArchivedStamp.collection.name,
            pipeline: [{ $match: byUser }, { $project: { user: 1 } }],
        } },
        { $group: { _id: "$_id", user: { $first: "$user" } } },
        { $group: { _id: "$user", stamps: { $sum: 1 } } },
    ]
}

export const countLifetimeStamps = async (user) => {
    const [total] = await Reservation.aggregate(lifetimeStampTotals(user))
    return total?.stamps ?? 0
}
