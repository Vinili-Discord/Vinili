/**
 * Ordini dal sito in attesa di pagamento PayPal (importo unico al centesimo)
 * + email PayPal già lette dal bot (per non contarle due volte).
 */
const mongoose = require("mongoose") as typeof import("mongoose");
const { Schema, model, models } = mongoose;

const SHOP_PAYMENT_STATUS = Object.freeze({
  /** aspetta l'email di PayPal */
  WAITING: "waiting",
  /** la persona ha mandato lo screen: lo staff controlla (l'email può ancora confermarlo) */
  MANUAL: "manual",
  PAID: "paid",
  CANCELLED: "cancelled",
});

const shopPaymentSchema = new Schema(
  {
    guildId: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: "", trim: true, maxlength: 80 },
    userAvatarUrl: { type: String, default: "", trim: true, maxlength: 400 },
    kind: { type: String, required: true, enum: ["donazione", "sponsor", "giftcard", "mc_pack"] },
    tier: { type: String, default: null, trim: true, maxlength: 48 },
    label: { type: String, default: "", trim: true, maxlength: 120 },
    /** prezzo del listino (con sconti) */
    baseEur: { type: Number, required: true },
    /** quello da pagare (prezzo pieno − credito giftcard) */
    amountEur: { type: Number, required: true, index: true },
    /** quando ha cliccato «Paga su PayPal»: serve a capire di chi è il pagamento */
    paypalOpenedAt: { type: Date, default: null },
    /** false = prezzo che non torna col listino: niente conferma automatica, decide lo staff */
    autoOk: { type: Boolean, default: true },
    refCode: { type: String, default: null, trim: true, maxlength: 32 },
    sponsor: { type: Schema.Types.Mixed, default: null },
    status: { type: String, default: SHOP_PAYMENT_STATUS.WAITING, enum: Object.values(SHOP_PAYMENT_STATUS), index: true },
    /** fino a quando l'ordine resta aperto */
    reservedUntil: { type: Date, required: true },
    ticketId: { type: String, default: "", trim: true, maxlength: 32 },
    paidAt: { type: Date, default: null },
    payerName: { type: String, default: "", trim: true, maxlength: 120 },
    mailKey: { type: String, default: "", trim: true, maxlength: 200 },
    /** se valorizzato il ruolo va a questa persona (regalo) */
    giftUserId: { type: String, default: "", trim: true, maxlength: 32 },
    giftUserName: { type: String, default: "", trim: true, maxlength: 80 },
    giftUserAvatarUrl: { type: String, default: "", trim: true, maxlength: 400 },
    /** Codici giftcard applicati a questo ordine (riserva → redeem al paid). */
    giftCodes: { type: [String], default: [] },
    giftCreditEur: { type: Number, default: 0 },
    /** Codice giftcard emesso (solo kind giftcard). */
    issuedGiftCode: { type: String, default: "", trim: true, maxlength: 24 },
  },
  { timestamps: true },
);

shopPaymentSchema.index({ amountEur: 1, status: 1, reservedUntil: 1 });

const paypalMailSeenSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 200 },
    amounts: { type: [Number], default: [] },
    matchedOrderId: { type: String, default: "" },
    note: { type: String, default: "", maxlength: 200 },
    /* si cancellano da sole dopo 30 giorni */
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
  },
  { timestamps: false },
);

const ShopPayment: any = models.ShopPayment || model("ShopPayment", shopPaymentSchema, "shoppayments");
const PaypalMailSeen: any = models.PaypalMailSeen || model("PaypalMailSeen", paypalMailSeenSchema, "paypalmailseen");

export = { ShopPayment, PaypalMailSeen, SHOP_PAYMENT_STATUS };
