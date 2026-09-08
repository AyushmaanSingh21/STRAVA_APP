const mongoose = require('mongoose');

/**
 * One doc per athlete per month — the cached aggregate the leaderboard reads.
 * Written by the athlete's own client from their own login (POST /stats/sync),
 * never by scraping anyone else. See docs/PHASE-2-CIRCLES.md.
 */
const monthlyStatSchema = new mongoose.Schema({
  stravaId: { type: String, required: true, index: true },
  month: {
    type: String,
    required: true,
    index: true,
    match: [/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM'],
  },
  distanceKm: { type: Number, required: true, min: 0, max: 5000 },
  runs: { type: Number, required: true, min: 0, max: 500 },
  timeMin: { type: Number, required: true, min: 0, max: 60000 },
  elevationM: { type: Number, default: 0, min: 0, max: 200000 },
  activeDays: { type: Number, default: 0, min: 0, max: 31 },
  streak: { type: Number, default: 0, min: 0, max: 31 },
  updatedAt: { type: Date, default: Date.now },
});

// One row per athlete per month — re-syncs upsert, never duplicate.
monthlyStatSchema.index({ stravaId: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('MonthlyStat', monthlyStatSchema);
