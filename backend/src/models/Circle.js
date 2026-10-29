const mongoose = require('mongoose');

/**
 * A friend leaderboard group. Invite-only via the share code
 * (e.g. RUN-7F3K → /circle/RUN-7F3K). No Strava club API involved —
 * the club endpoints were removed by Strava in Sept 2026.
 */
const circleSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    match: [/^RUN-[A-HJ-NP-Z2-9]{4}$/, 'code must look like RUN-7F3K'],
  },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  ownerStravaId: { type: String, required: true, index: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Circle', circleSchema);
