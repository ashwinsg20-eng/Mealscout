import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Smart Bill Scanner history. Stored only when a signed-in user ticks "Save to Recent Scans".
// Holds the user-confirmed STRUCTURED bill summary only: never the screenshot, never raw OCR text,
// no address / phone / order id. Users can delete one scan or clear all.
const money = { type: Number, min: 0, max: 100_000_000, default: null };
const billScanSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    source: { type: String, enum: ['ocr', 'manual'], required: true },
    platformId: { type: String, enum: ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', null], default: null },
    restaurantName: { type: String, maxlength: 80, default: null },
    items: [{ _id: false, name: { type: String, maxlength: 80, required: true }, quantity: { type: Number, min: 1, max: 50 }, linePaise: money }],
    subtotalPaise: money,
    additionalPaise: money,
    discountPaise: money,
    finalPaise: money,
    // the confirmed charge lines (null = unknown), so a saved scan can be re-checked exactly as confirmed
    charges: { _id: false, deliveryPaise: money, platformFeePaise: money, packagingPaise: money, taxPaise: money, otherPaise: money },
    best: {
      platformId: { type: String, default: null },
      restaurantName: { type: String, maxlength: 80, default: null },
      finalPaise: money,
      matchType: { type: String, enum: ['exact', 'similar', null], default: null },
    },
    savingsPaise: money,
    savingsPct: { type: Number, min: 0, max: 100, default: null },
    healthScore: { type: Number, min: 0, max: 100, default: null },
    healthLabel: { type: String, maxlength: 40, default: null },
  },
  { timestamps: true },
);
billScanSchema.index({ userId: 1, createdAt: -1 });
export const BillScan = model('BillScan', billScanSchema);
