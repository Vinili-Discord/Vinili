const mongoose = require("mongoose") as typeof import("mongoose");

const { Schema, model, models } = mongoose;

const COLLECTION = "blogarticleschedules";

/**
 * Articoli approvati (forum «approvazione articoli») programmati per il forum blog.
 * status: pending → publishing → sent | failed | cancelled
 */
const blogArticleScheduleSchema = new Schema(
  {
    guildId: { type: String, required: true },
    /** post originale nel forum approvazione articoli */
    sourceThreadId: { type: String, required: true, index: true },
    authorId: { type: String, default: "" },
    title: { type: String, default: "" },
    /** tag del forum blog da applicare */
    tagIds: { type: [String], default: [] },
    /** ruoli da pingare (uno per tag che ha un ruolo con lo stesso nome) */
    roleIds: { type: [String], default: [] },
    publishAt: { type: Date, required: true },
    scheduledBy: { type: String, default: "" },
    status: { type: String, default: "pending", index: true },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: "" },
    claimedAt: { type: Date, default: null },
    resultThreadId: { type: String, default: "" },
    sentAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: COLLECTION },
);

blogArticleScheduleSchema.index({ status: 1, publishAt: 1 });
blogArticleScheduleSchema.index({ sourceThreadId: 1, status: 1 });

const BlogArticleSchedule: any =
  models.BlogArticleSchedule || model("BlogArticleSchedule", blogArticleScheduleSchema, COLLECTION);

export = {
  COLLECTION,
  BlogArticleSchedule,
};
