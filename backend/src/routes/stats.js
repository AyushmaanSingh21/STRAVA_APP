const express = require('express');
const MonthlyStat = require('../models/MonthlyStat');
const User = require('../models/User');
const verifyStravaToken = require('../middleware/verifyStravaToken');

const router = express.Router();

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const currentMonthKey = () => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * POST /stats/sync — upsert this month's aggregate for the verified athlete.
 * Called by the client on every Recap visit (fire-and-forget). Cheap:
 * no Strava calls beyond the one token verification.
 */
router.post('/sync', verifyStravaToken, async (req, res) => {
  try {
    const month = req.body.month || currentMonthKey();
    if (!MONTH_RE.test(month)) {
      return res.status(400).json({ error: 'month must be YYYY-MM' });
    }

    const distanceKm = num(req.body.distanceKm);
    const runs = num(req.body.runs);
    const timeMin = num(req.body.timeMin);
    const elevationM = num(req.body.elevationM) ?? 0;
    const activeDays = num(req.body.activeDays) ?? 0;
    const streak = num(req.body.streak) ?? 0;

    if (distanceKm === null || runs === null || timeMin === null) {
      return res.status(400).json({ error: 'distanceKm, runs and timeMin are required numbers' });
    }
    // Sane caps — reject garbage/negative payloads before they touch the DB.
    if (
      distanceKm < 0 || distanceKm > 5000 ||
      runs < 0 || runs > 500 ||
      timeMin < 0 || timeMin > 60000 ||
      elevationM < 0 || elevationM > 200000 ||
      activeDays < 0 || activeDays > 31 ||
      streak < 0 || streak > 31
    ) {
      return res.status(400).json({ error: 'stat out of range' });
    }

    const stat = await MonthlyStat.findOneAndUpdate(
      { stravaId: req.stravaId, month },
      {
        stravaId: req.stravaId,
        month,
        distanceKm,
        runs: Math.round(runs),
        timeMin: Math.round(timeMin),
        elevationM: Math.round(elevationM),
        activeDays: Math.round(activeDays),
        streak: Math.round(streak),
        updatedAt: new Date(),
      },
      { upsert: true, new: true, runValidators: true }
    );

    // Keep the identity row fresh while we're here (same as /api/users/track).
    const a = req.athlete;
    await User.findOneAndUpdate(
      { stravaId: req.stravaId },
      {
        stravaId: req.stravaId,
        firstname: a.firstname,
        lastname: a.lastname,
        profile: a.profile,
        lastLogin: new Date(),
      },
      { upsert: true }
    );

    res.json({ success: true, month, stat });
  } catch (error) {
    console.error('[STATS] sync failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to sync stats' });
  }
});

module.exports = router;
