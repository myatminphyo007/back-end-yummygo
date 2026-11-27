import mongoose from "mongoose"

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, enum: ["customer", "owner", "admin"], default: "customer" },
    profileImage: { type: String, default: "" },
    // the visitor's own growing mascot
    petName: { type: String, default: "" },
    petGender: { type: String, enum: ["", "boy", "girl"], default: "" },
    petOutfit: {
        type: String,
        enum: ["", "spring", "summer", "autumn", "winter", "happi", "santa", "kimono", "witch", "graduation"],
        default: "",
    }
}, { timestamps: true })

const User = mongoose.model("User", userSchema)
export default User
