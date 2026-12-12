# Database schema (MongoDB)

All money is stored in **integer paise**. Unknown charges are `null`, never `0`. Every catalogue record carries `dataType` (`live | licensed | curated | user_provided | simulated`) and a timestamp.

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER ||--o{ AUTH_TOKEN : has
  USER ||--o{ SAVED_LOCATION : saves
  USER ||--o{ FAVORITE : saves
  USER ||--o{ SEARCH_HISTORY : creates
  USER ||--o{ ALERT : sets
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ EXPENSE : records
  USER ||--o| BUDGET : has
  PLATFORM ||--o{ CHARGE_RULE : defines
  PLATFORM ||--o{ COUPON : offers
  RESTAURANT ||--o{ PLATFORM_LISTING : "listed on"
  PLATFORM ||--o{ PLATFORM_LISTING : lists
  RESTAURANT ||--o{ MENU_LISTING : sells
  DISH ||--o{ MENU_LISTING : "canonical for"
  PLATFORM ||--o{ MENU_LISTING : prices
  MENU_LISTING ||--o{ PRICE_OBSERVATION : "history of"
  MENU_LISTING ||--o{ ALERT : watched
  USER ||--o{ AUDIT_LOG : acts
  USER ||--o{ IMPORT_LOG : imports

  USER { ObjectId _id string email UK string passwordHash string role string status object twoFactor object preferences }
  SESSION { ObjectId userId string familyId string tokenHash UK string[] previousHashes date expiresAt_TTL date revokedAt }
  RESTAURANT { string restaurantId UK string name GeoJSON location_2dsphere string locality string dataType }
  PLATFORM_LISTING { string restaurantId string platformId number rating number totalReviews bool serviceable }
  DISH { string dishId UK string canonicalName string category string foodType string portionSize bool isCombo }
  MENU_LISTING { string recordId UK string restaurantId string dishId string platformId int pricePaise int packagingPaise bool available date collectedAt }
  CHARGE_RULE { string platformId string city int deliveryBasePaise int deliveryPerKmPaise int platformFeePaise int smallOrderFeePaise number taxRatePct number maxServiceKm }
  COUPON { string code string platformId string discountType number value int minOrderPaise int maxDiscountPaise bool firstOrderOnly date expiresAt string verificationStatus }
  PRICE_OBSERVATION { ObjectId menuListingId int basePricePaise date observedAt string dataType string source }
  ALERT { ObjectId userId ObjectId menuListingId int targetPricePaise string channel string status }
  EXPENSE { ObjectId userId date orderedAt string platformId int totalPaise int feesPaise int discountPaise }
```

## Indexes

| Collection | Index | Purpose |
|---|---|---|
| users | `email` unique, `googleSub` unique sparse | login, OAuth |
| sessions | `tokenHash` unique, `previousHashes`, `familyId`, TTL on `expiresAt` | rotation and reuse detection, auto-expiry |
| authtokens | `tokenHash` unique, TTL on `expiresAt` | single-use verify/reset tokens |
| restaurants, localities | `location` 2dsphere | `$nearSphere` nearby queries |
| menulistings | `recordId` unique; `{dishId, restaurantId, platformId}` | comparison lookups |
| platformlistings | `{restaurantId, platformId}` unique | ratings per platform |
| coupons | `{platformId, code}` unique, `expiresAt` | eligibility |
| priceobservations | `{menuListingId, observedAt:-1}` | history and alerts |
| dishes | text index (name, description, category, cuisine) | optional keyword search |
| favorites | `{userId, type, refId}` unique | no duplicates |
| auditlogs | `createdAt:-1`, `action` | security review |

Other collections: `searchhistories`, `searchstats` (anonymous daily counts), `alerts`, `notifications` (`dedupeKey`), `expenses`, `budgets`, `feedbacks`, `importlogs`, `chargerules`, `platforms`, `localities`.
