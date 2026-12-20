const mongoose = require("mongoose") as typeof import("mongoose");
const { Schema, model, models } = mongoose;

const WEB_TICKET_CATEGORIES = Object.freeze([
  "supporto",
  "partnership",
  "high",
  "perks",
]);

/** Ticket del sito Minecraft: restano fuori dalle categorie Discord. */
const MC_WEB_TICKET_CATEGORIES = Object.freeze([
  "mc_report",
  "mc_tags",
  "mc_account",
  "mc_password",
]);

const WEB_TICKET_CATEGORY_LEGACY = Object.freeze(["segnalazione", "tecnico", "altro"]);

const WEB_TICKET_STATUS = Object.freeze({
  OPEN: "open",
  CLAIMED: "claimed",
  CLOSED: "closed",
});

const siteWebTicketSchema = new Schema(
  {
    guildId: { type: String, required: true, index: true },
    ticketNumber: { type: Number, required: true },
    userId: { type: String, required: true, index: true },
    authorName: { type: String, default: "", trim: true, maxlength: 80 },
    authorAvatarUrl: { type: String, default: "", trim: true, maxlength: 400 },
    category: {
      type: String,
      required: true,
      enum: [...WEB_TICKET_CATEGORIES, ...MC_WEB_TICKET_CATEGORIES, ...WEB_TICKET_CATEGORY_LEGACY],
      default: "supporto",
      index: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      required: true,
      enum: Object.values(WEB_TICKET_STATUS),
      default: WEB_TICKET_STATUS.OPEN,
      index: true,
    },
    claimedBy: { type: String, default: null, index: true },
    claimedByName: { type: String, default: "", trim: true, maxlength: 80 },
    claimedAt: { type: Date, default: null },
    closedBy: { type: String, default: null },
    closedByName: { type: String, default: "", trim: true, maxlength: 80 },
    closedAt: { type: Date, default: null },
    closeReason: { type: String, default: "", trim: true, maxlength: 500 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastMessagePreview: { type: String, default: "", trim: true, maxlength: 180 },
    lastAuthorKind: { type: String, default: "user", trim: true, maxlength: 16 },
    /* ticketSlaPushOnce2: epoch lastMessageAt già pushata OS — evita re-push dopo trim/dismiss inbox */
    slaOsPushEpochMs: { type: Number, default: null },
    messageCount: { type: Number, default: 0 },
    addedUsers: {
      type: [
        {
          id: { type: String, required: true, trim: true, maxlength: 32 },
          name: { type: String, default: "", trim: true, maxlength: 80 },
          avatarUrl: { type: String, default: "", trim: true, maxlength: 400 },
        },
      ],
      default: [],
    },
    closeRequestedBy: { type: String, default: null },
    closeRequestedByName: { type: String, default: "", trim: true, maxlength: 80 },
    closeRequestedAt: { type: Date, default: null },
    closeRequestReason: { type: String, default: "", trim: true, maxlength: 1800 },
        ratingTicketScore: { type: Number, default: null, min: 1, max: 5 },
    ratingStafferScore: { type: Number, default: null, min: 1, max: 5 },
    ratingBy: { type: String, default: null, index: true },
    ratingAt: { type: Date, default: null },
    ratedStafferId: { type: String, default: null, index: true },
    ratedStafferName: { type: String, default: "", trim: true, maxlength: 80 },
        closeLogChannelId: { type: String, default: "", trim: true, maxlength: 32 },
    closeLogMessageId: { type: String, default: "", trim: true, maxlength: 32 },
        partnerManagerShopRedeemTier: { type: Number, default: null },
    partnerManagerShopRedeemAckResult: { type: String, default: null, trim: true, maxlength: 32 },
    partnerManagerShopRedeemAckAt: { type: Date, default: null },
    /* Checkout donazioni/sponsor: conferma staff → ruolo + embed ringraziamento */
    shopOrderKind: { type: String, default: null, trim: true, maxlength: 24 },
    shopOrderTier: { type: String, default: null, trim: true, maxlength: 24 },
    shopOrderLabel: { type: String, default: null, trim: true, maxlength: 120 },
    shopOrderAmountEur: { type: Number, default: null },
    shopOrderRefCode: { type: String, default: null, trim: true, maxlength: 32 },
    shopOrderStatus: { type: String, default: null, trim: true, maxlength: 24 },
    shopOrderCompletedAt: { type: Date, default: null },
    shopOrderCompletedBy: { type: String, default: null, trim: true, maxlength: 32 },
    /* Sponsor: cosa ha comprato + testo/link/immagine dell'annuncio (vedi webTicketShopOrder) */
    shopOrderSponsor: { type: Schema.Types.Mixed, default: null },
    /* Campagna sponsor creata alla conferma (SponsorCampaign._id) */
    shopOrderCampaignId: { type: String, default: null, trim: true, maxlength: 32 },
    shopOrderRejectReason: { type: String, default: null, trim: true, maxlength: 300 },
    /* Ordine con importo unico (ShopPayment._id): l'email PayPal lo conferma da solo */
    shopOrderPaymentId: { type: String, default: null, trim: true, maxlength: 32 },
    /* Regalo: il ruolo va a questa persona invece che a chi ha pagato */
    shopOrderGiftUserId: { type: String, default: null, trim: true, maxlength: 32 },
    shopOrderGiftUserName: { type: String, default: null, trim: true, maxlength: 80 },
    /* Ticket Perks: selfie / follower / supporter. Lo staff conferma e il bot assegna il ruolo. */
    perkKind: { type: String, default: null, trim: true, maxlength: 24 },
    perkStatus: { type: String, default: null, trim: true, maxlength: 24 },
    perkRoleKey: { type: String, default: null, trim: true, maxlength: 24 },
    perkRoleId: { type: String, default: null, trim: true, maxlength: 32 },
    perkCompletedAt: { type: Date, default: null },
    perkCompletedBy: { type: String, default: null, trim: true, maxlength: 32 },
    perkRejectReason: { type: String, default: null, trim: true, maxlength: 300 },
        /* sparse+null → E11000 su multi null; partial solo stringhe non vuote */
        discordImportKey: { type: String, default: null, trim: true, maxlength: 80 },
    /* ticketListDedupeSrv1: mirror import nascosto in lista (resta apribile via id diretto) */
    listHidden: { type: Boolean, default: false, index: true },
    duplicateOf: { type: Schema.Types.ObjectId, default: null, index: true, ref: "SiteWebTicket" },
  },
  { timestamps: true },
);

siteWebTicketSchema.index({ guildId: 1, ticketNumber: 1 }, { unique: true });
siteWebTicketSchema.index(
  { guildId: 1, discordImportKey: 1 },
  {
    unique: true,
    name: "guildId_1_discordImportKey_1_partial",
    partialFilterExpression: { discordImportKey: { $type: "string", $gt: "" } },
  },
);
siteWebTicketSchema.index({ guildId: 1, status: 1, lastMessageAt: -1 });
siteWebTicketSchema.index({ guildId: 1, userId: 1, status: 1, updatedAt: -1 });
siteWebTicketSchema.index({ guildId: 1, "addedUsers.id": 1, status: 1 });
siteWebTicketSchema.index({ guildId: 1, listHidden: 1, lastMessageAt: -1 });

const siteWebTicketMessageSchema = new Schema(
  {
    guildId: { type: String, required: true, index: true },
    ticketId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "SiteWebTicket" },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, default: "", trim: true, maxlength: 80 },
    authorAvatarUrl: { type: String, default: "", trim: true, maxlength: 400 },
    authorKind: {
      type: String,
      required: true,
      enum: ["user", "staff", "bot", "system"],
      default: "user",
    },
    authorRoleId: { type: String, default: null, trim: true, maxlength: 32 },
    authorRoleName: { type: String, default: "", trim: true, maxlength: 80 },
    authorRoleKey: { type: String, default: "", trim: true, maxlength: 40 },
    content: { type: String, default: "", trim: true, maxlength: 8000 },
    imageUrls: { type: [String], default: [] },
    replyToId: { type: Schema.Types.ObjectId, default: null, ref: "SiteWebTicketMessage", index: true },
    editedAt: { type: Date, default: null },
    /* msgReadReceipts1: WhatsApp-style ✓ / ✓✓ */
    readBy: {
      type: [
        {
          userId: { type: String, required: true, trim: true, maxlength: 32 },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    reactions: {
      type: [
        {
          key: { type: String, required: true, trim: true, maxlength: 80 },
          emoji: { type: String, required: true, trim: true, maxlength: 80 },
          emojiId: { type: String, default: null, trim: true, maxlength: 32 },
          name: { type: String, default: "", trim: true, maxlength: 64 },
          animated: { type: Boolean, default: false },
          userIds: { type: [String], default: [] },
          users: {
            type: [
              {
                id: { type: String, required: true, trim: true, maxlength: 32 },
                name: { type: String, default: "Utente", trim: true, maxlength: 80 },
              },
            ],
            default: [],
          },
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

siteWebTicketMessageSchema.index({ ticketId: 1, createdAt: 1 });
siteWebTicketMessageSchema.index({ guildId: 1, createdAt: -1 });

const siteWebTicketCounterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const SiteWebTicket: any = models.SiteWebTicket || model("SiteWebTicket", siteWebTicketSchema, "sitewebtickets");
const SiteWebTicketMessage: any =
  models.SiteWebTicketMessage ||
  model("SiteWebTicketMessage", siteWebTicketMessageSchema, "sitewebticketmessages");
const SiteWebTicketCounter: any =
  models.SiteWebTicketCounter ||
  model("SiteWebTicketCounter", siteWebTicketCounterSchema, "sitewebticketcounters");

async function nextWebTicketNumber(guildId?) {
  const id = `web_ticket:${String(guildId || "").trim()}`;
  const doc: any = await SiteWebTicketCounter.findByIdAndUpdate(
    id,
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  ).lean();
  return Math.max(1, Number(doc?.seq) || 1);
}

export = {
  WEB_TICKET_CATEGORIES,
  MC_WEB_TICKET_CATEGORIES,
  WEB_TICKET_STATUS,
  SiteWebTicket,
  SiteWebTicketMessage,
  nextWebTicketNumber,
};
