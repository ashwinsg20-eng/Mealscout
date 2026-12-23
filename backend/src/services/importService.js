// Admin dataset import (CSV in the MealScout template, or JSON array of the same objects).
// Validates every row, rejects (with reasons) instead of silently dropping, de-duplicates,
// keeps provenance (Data_Type, Data_Source, Collected_At) and records a price observation
// for each imported price so history/alerts work on genuine observations.
import Papa from 'papaparse';
import { z } from 'zod';
import { Restaurant, Dish, PlatformListing, MenuListing, PriceObservation } from '../models/catalog.js';
import { normalise } from '../algorithms/textMatch.js';
import { rupeesToPaise } from '../algorithms/money.js';

export const PLATFORM_IDS = ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct'];
const FORMULA = /^[=+\-@\t\r]/;
const TEXT_FIELDS = ['Restaurant_Name', 'Outlet_Name', 'Dish_Name', 'Dish_Description', 'Category', 'Cuisine', 'Ingredients', 'Locality', 'City', 'Pricing_Conditions', 'Data_Source', 'Coupon_Code'];

const money = z.union([z.string(), z.number()]).optional().transform((v, ctx) => {
  if (v === undefined || v === null || v === '') return null;
  const p = rupeesToPaise(String(v).replace(/[₹,]/g, ''));
  if (p === null || p < 0 || p > 10_000_000) {
    ctx.addIssue({ code: 'custom', message: 'invalid amount' });
    return z.NEVER;
  }
  return p;
});

const rowSchema = z.object({
  Record_ID: z.string().trim().min(1).max(80),
  Platform: z.string().trim().toLowerCase().refine((p) => PLATFORM_IDS.includes(p), 'unknown platform'),
  Restaurant_ID: z.string().trim().min(1).max(40),
  Restaurant_Name: z.string().trim().min(1).max(120),
  Outlet_Name: z.string().trim().max(160).optional().default(''),
  Dish_ID: z.string().trim().max(40).optional().default(''),
  Dish_Name: z.string().trim().min(1).max(160),
  Dish_Description: z.string().max(500).optional().default(''),
  Category: z.string().trim().toLowerCase().max(40).optional().default('other'),
  Cuisine: z.string().trim().max(40).optional().default(''),
  Food_Type: z.string().trim().toLowerCase().refine((v) => ['veg', 'non-veg', 'egg', 'vegan'].includes(v), 'Food_Type must be veg/non-veg/egg/vegan'),
  Ingredients: z.string().max(400).optional().default(''),
  Portion_Size: z.string().trim().max(30).optional().default('regular'),
  Quantity: z.coerce.number().int().min(1).max(50).optional().default(1),
  Base_Price: money.refine((v) => v !== null && v > 0, 'Base_Price required and > 0'),
  Packaging_Fee: money,
  Rating: z.union([z.string(), z.number()]).optional().transform((v) => (v === '' || v === undefined ? null : Number(v))).refine((v) => v === null || (v >= 0 && v <= 5), 'Rating 0..5'),
  Total_Reviews: z.union([z.string(), z.number()]).optional().transform((v) => (v === '' || v === undefined ? null : parseInt(v, 10))),
  City: z.string().trim().min(1).max(60),
  Locality: z.string().trim().min(1).max(60),
  PIN_Code: z.string().trim().regex(/^[1-9]\d{5}$/, 'invalid PIN').optional().or(z.literal('')),
  Latitude: z.coerce.number().min(6).max(37),
  Longitude: z.coerce.number().min(68).max(98),
  Availability: z.string().trim().toLowerCase().optional().default('available'),
  Image_URL: z.string().url().optional().or(z.literal('')),
  Order_URL: z.string().url().optional().or(z.literal('')),
  Data_Source: z.string().trim().max(160).optional().default('admin import'),
  Data_Type: z.enum(['live', 'licensed', 'curated', 'user_provided', 'simulated']),
  Collected_At: z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'invalid Collected_At'),
  Pricing_Conditions: z.string().max(300).optional().default(''),
});

export function parseUpload(buffer, filename) {
  const text = buffer.toString('utf8').replace(/^﻿/, '');
  if (/\.json$/i.test(filename)) {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error('JSON must be an array of rows');
    return { rows: data, format: 'json' };
  }
  const r = Papa.parse(text, { header: true, skipEmptyLines: true, dynamicTyping: false });
  if (r.errors?.length && !r.data?.length) throw new Error(`CSV parse error: ${r.errors[0].message}`);
  return { rows: r.data, format: 'csv' };
}

export function validateRows(rows) {
  const accepted = [];
  const rejects = [];
  const seen = new Set();
  let duplicates = 0;
  rows.forEach((raw, i) => {
    const line = i + 2;
    for (const f of TEXT_FIELDS) {
      if (typeof raw?.[f] === 'string' && FORMULA.test(raw[f])) {
        rejects.push({ line, record: raw.Record_ID, reason: `${f}: spreadsheet formula not allowed` });
        return;
      }
    }
    const r = rowSchema.safeParse(raw);
    if (!r.success) {
      rejects.push({ line, record: raw?.Record_ID, reason: r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
      return;
    }
    const v = r.data;
    const key = `${v.Platform}|${v.Restaurant_ID}|${normalise(v.Dish_Name)}|${v.Portion_Size}`;
    if (seen.has(key)) {
      duplicates++;
      return;
    }
    seen.add(key);
    accepted.push(v);
  });
  return { accepted, rejects, duplicates };
}

/**
 * @param {object[]} rows  raw rows
 * @param {{dryRun?:boolean, createObservations?:boolean}} opts
 */
export async function importListingRows(rows, { dryRun = false, createObservations = true } = {}) {
  const { accepted, rejects, duplicates } = validateRows(rows);
  const summary = { totalRows: rows.length, accepted: accepted.length, rejected: rejects.length, duplicates, rejects: rejects.slice(0, 500), created: {} };
  if (dryRun || !accepted.length) return summary;

  const dishCache = new Map((await Dish.find({}).lean()).map((d) => [d.dishId, d]));
  const dishByKey = new Map([...dishCache.values()].map((d) => [`${d.normalizedName}|${d.foodType}|${normalise(d.portionSize || 'regular')}`, d]));
  let newDishes = 0;
  const restOps = [];
  const plOps = [];
  const menuOps = [];
  const obs = [];
  const seenRest = new Set();
  for (const v of accepted) {
    // dish resolution: explicit Dish_ID, else exact normalised name + diet + portion, else create
    let dishId = v.Dish_ID;
    if (!dishId || !dishCache.has(dishId)) {
      const key = `${normalise(v.Dish_Name)}|${v.Food_Type}|${normalise(v.Portion_Size)}`;
      const existing = dishByKey.get(key);
      if (existing) dishId = existing.dishId;
      else {
        dishId = dishId || `D-${Buffer.from(key).toString('base64url').slice(0, 16)}`;
        const doc = { dishId, canonicalName: v.Dish_Name, normalizedName: normalise(v.Dish_Name), description: v.Dish_Description, ingredients: v.Ingredients, category: v.Category, cuisine: v.Cuisine, foodType: v.Food_Type, portionSize: v.Portion_Size, isCombo: /combo|meal|thali/i.test(v.Dish_Name) };
        await Dish.updateOne({ dishId }, { $setOnInsert: doc }, { upsert: true });
        dishCache.set(dishId, doc);
        dishByKey.set(key, doc);
        newDishes++;
      }
    }
    if (!seenRest.has(v.Restaurant_ID)) {
      seenRest.add(v.Restaurant_ID);
      restOps.push({
        updateOne: {
          filter: { restaurantId: v.Restaurant_ID },
          update: {
            $set: { name: v.Restaurant_Name, outletName: v.Outlet_Name || v.Restaurant_Name, normalizedName: normalise(v.Restaurant_Name), locality: v.Locality, city: v.City, pinCode: v.PIN_Code || undefined, location: { type: 'Point', coordinates: [v.Longitude, v.Latitude] }, dataType: v.Data_Type },
            $addToSet: { categories: v.Category, cuisines: v.Cuisine || 'Other' },
          },
          upsert: true,
        },
      });
    }
    plOps.push({
      updateOne: {
        filter: { restaurantId: v.Restaurant_ID, platformId: v.Platform },
        update: { $set: { rating: v.Rating, totalReviews: v.Total_Reviews, dataType: v.Data_Type, source: v.Data_Source, collectedAt: new Date(v.Collected_At), externalName: v.Outlet_Name || v.Restaurant_Name } },
        upsert: true,
      },
    });
    menuOps.push({
      updateOne: {
        filter: { recordId: v.Record_ID },
        update: {
          $set: {
            restaurantId: v.Restaurant_ID, dishId, platformId: v.Platform, externalName: v.Dish_Name, normalizedName: normalise(v.Dish_Name), pricePaise: v.Base_Price, packagingPaise: v.Packaging_Fee, portionSize: v.Portion_Size, quantity: v.Quantity,
            available: v.Availability !== 'unavailable', orderUrl: v.Order_URL || undefined, imageUrl: v.Image_URL || undefined, pricingConditions: v.Pricing_Conditions, dataType: v.Data_Type, source: v.Data_Source, collectedAt: new Date(v.Collected_At),
          },
        },
        upsert: true,
      },
    });
    obs.push({ ...v, _dishId: dishId });
  }
  if (restOps.length) await Restaurant.bulkWrite(restOps, { ordered: false });
  if (plOps.length) await PlatformListing.bulkWrite(plOps, { ordered: false });
  const mr = await MenuListing.bulkWrite(menuOps, { ordered: false });
  if (createObservations) {
    const ids = new Map((await MenuListing.find({ recordId: { $in: obs.map((o) => o.Record_ID) } }, { recordId: 1 }).lean()).map((m) => [m.recordId, m._id]));
    const docs = obs.map((v) => ({ menuListingId: ids.get(v.Record_ID), recordId: v.Record_ID, platformId: v.Platform, restaurantId: v.Restaurant_ID, dishId: v._dishId, basePricePaise: v.Base_Price, packagingPaise: v.Packaging_Fee, conditions: v.Pricing_Conditions, dataType: v.Data_Type, source: v.Data_Source, observedAt: new Date(v.Collected_At) }));
    await PriceObservation.insertMany(docs, { ordered: false });
  }
  summary.created = { restaurants: restOps.length, dishesCreated: newDishes, menuListingsUpserted: mr.upsertedCount + mr.modifiedCount, observations: createObservations ? obs.length : 0 };
  return summary;
}

/** CSV export that neutralises spreadsheet formulas (prefixes a single quote). */
export function toSafeCsv(rows) {
  const safe = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && FORMULA.test(v) ? `'${v}` : v])));
  return Papa.unparse(safe);
}
