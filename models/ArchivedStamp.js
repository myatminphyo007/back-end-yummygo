import mongoose from "mongoose"

const archivedStampSchema = new mongoose.Schema({
    // Keep the reservation ID so an award is counted once during shop cleanup.
    _id: { type: mongoose.Schema.Types.ObjectId, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
}, { versionKey: false })

export default mongoose.model("ArchivedStamp", archivedStampSchema)
