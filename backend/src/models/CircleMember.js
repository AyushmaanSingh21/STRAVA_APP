const mongoose = require('mongoose');

/**
 * Membership of an athlete in a Circle. Identity comes from the verified
 * Strava token at join time — clients can never join as someone else.
 * `sharing: false` opts out of appearing on others' boards (privacy).
 */
const circleMemberSchema = new mongoose.Schema({
  circleCode: { type: String, required: true, uppercase: true, trim: true, index: true },
  stravaId: { type: String, required: true, index: true },
  firstname: { type: String, default: '' },
  profile: { type: String, default: '' },
  joinedAt: { type: Date, default: Date.now },
  sharing: { type: Boolean, default: true },
});

circleMemberSchema.index({ circleCode: 1, stravaId: 1 }, { unique: true });

module.exports = mongoose.model('CircleMember', circleMemberSchema);
