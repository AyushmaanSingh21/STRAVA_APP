const express = require('express');
const Circle = require('../models/Circle');
const CircleMember = require('../models/CircleMember');
const MonthlyStat = require('../models/MonthlyStat');
const verifyStravaToken = require('../middleware/verifyStravaToken');

const router = express.Router();

// Unambiguous alphabet — no 0/O, 1/I/L to misread off a shared link.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomCode = () => {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return `RUN-${s}`;
};

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const currentMonthKey = () => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

// Leaderboard-sortable metrics and their MonthlyStat fields.
const METRICS = {
  distance: 'distanceKm',
  runs: 'runs',
  time: 'timeMin',
  days: 'activeDays',
  streak: 'streak',
};

const normaliseCode = (raw) => String(raw || '').toUpperCase().trim();

/**
 * POST /circles — create a Circle. Owner auto-joins as a sharing member.
 * Body: { name } (1–60 chars). Returns { code, sharePath }.
 */
router.post('/', verifyStravaToken, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name || name.length > 60) {
      return res.status(400).json({ error: 'name is required (max 60 chars)' });
    }

    // Retry on the (unlikely) code collision.
    let circle = null;
    for (let attempt = 0; attempt < 5 && !circle; attempt++) {
      try {
        circle = await Circle.create({
          code: randomCode(),
          name,
          ownerStravaId: req.stravaId,
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }
    if (!circle) return res.status(500).json({ error: 'Could not allocate a code, try again' });

    await CircleMember.findOneAndUpdate(
      { circleCode: circle.code, stravaId: req.stravaId },
      {
        circleCode: circle.code,
        stravaId: req.stravaId,
        firstname: req.athlete.firstname || '',
        profile: req.athlete.profile || '',
        sharing: true,
      },
      { upsert: true }
    );

    res.json({ success: true, code: circle.code, name: circle.name, sharePath: `/circle/${circle.code}` });
  } catch (error) {
    console.error('[CIRCLES] create failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to create circle' });
  }
});

/**
 * POST /circles/:code/join — join via invite code. Identity comes from the
 * verified token, never the request body.
 */
router.post('/:code/join', verifyStravaToken, async (req, res) => {
  try {
    const code = normaliseCode(req.params.code);
    const circle = await Circle.findOne({ code });
    if (!circle) return res.status(404).json({ error: 'Circle not found' });

    const member = await CircleMember.findOneAndUpdate(
      { circleCode: code, stravaId: req.stravaId },
      {
        circleCode: code,
        stravaId: req.stravaId,
        firstname: req.athlete.firstname || '',
        profile: req.athlete.profile || '',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({ success: true, code, name: circle.name, sharing: member.sharing });
  } catch (error) {
    console.error('[CIRCLES] join failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to join circle' });
  }
});

/**
 * GET /circles/mine — circles the verified athlete belongs to.
 * (Declared before /:code routes so "mine" isn't parsed as a code.)
 */
router.get('/mine', verifyStravaToken, async (req, res) => {
  try {
    const memberships = await CircleMember.find({ stravaId: req.stravaId }).lean();
    const codes = memberships.map((m) => m.circleCode);
    const circles = await Circle.find({ code: { $in: codes } }).lean();
    const counts = await CircleMember.aggregate([
      { $match: { circleCode: { $in: codes }, sharing: true } },
      { $group: { _id: '$circleCode', members: { $sum: 1 } } },
    ]);
    const countByCode = Object.fromEntries(counts.map((c) => [c._id, c.members]));
    res.json({
      success: true,
      circles: circles.map((c) => ({
        code: c.code,
        name: c.name,
        members: countByCode[c.code] || 0,
        sharing: memberships.find((m) => m.circleCode === c.code)?.sharing ?? true,
      })),
    });
  } catch (error) {
    console.error('[CIRCLES] mine failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to list circles' });
  }
});

/**
 * GET /circles/:code/leaderboard?month=YYYY-MM&metric=distance
 * Public to code holders (the code IS the invite) — reads cached MonthlyStats
 * only. Never touches Strava. Only sharing members appear.
 */
router.get('/:code/leaderboard', async (req, res) => {
  try {
    const code = normaliseCode(req.params.code);
    const circle = await Circle.findOne({ code }).lean();
    if (!circle) return res.status(404).json({ error: 'Circle not found' });

    const month = req.query.month || currentMonthKey();
    if (!MONTH_RE.test(month)) {
      return res.status(400).json({ error: 'month must be YYYY-MM' });
    }
    const metric = METRICS[req.query.metric] ? req.query.metric : 'distance';
    const field = METRICS[metric];

    const members = await CircleMember.find({ circleCode: code, sharing: true }).lean();
    const stats = await MonthlyStat.find({
      month,
      stravaId: { $in: members.map((m) => m.stravaId) },
    }).lean();
    const statById = Object.fromEntries(stats.map((s) => [s.stravaId, s]));

    const entries = members
      .map((m) => ({
        stravaId: m.stravaId,
        firstname: m.firstname || 'Runner',
        profile: m.profile || '',
        value: statById[m.stravaId]?.[field] ?? 0,
        hasData: Boolean(statById[m.stravaId]),
        updatedAt: statById[m.stravaId]?.updatedAt ?? null,
      }))
      .sort((a, b) => b.value - a.value)
      .map((e, i) => ({ ...e, rank: i + 1 }));

    res.json({
      success: true,
      circle: { code: circle.code, name: circle.name },
      month,
      metric,
      entries,
    });
  } catch (error) {
    console.error('[CIRCLES] leaderboard failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

/**
 * PATCH /circles/:code/me — { sharing: bool } privacy toggle,
 * or { leave: true } to exit the circle.
 */
router.patch('/:code/me', verifyStravaToken, async (req, res) => {
  try {
    const code = normaliseCode(req.params.code);
    if (req.body.leave === true) {
      await CircleMember.deleteOne({ circleCode: code, stravaId: req.stravaId });
      return res.json({ success: true, left: true, code });
    }
    if (typeof req.body.sharing !== 'boolean') {
      return res.status(400).json({ error: 'sharing must be boolean or use { leave: true }' });
    }
    const member = await CircleMember.findOneAndUpdate(
      { circleCode: code, stravaId: req.stravaId },
      { sharing: req.body.sharing },
      { new: true }
    );
    if (!member) return res.status(404).json({ error: 'Not a member of this circle' });
    res.json({ success: true, code, sharing: member.sharing });
  } catch (error) {
    console.error('[CIRCLES] update failed:', error?.message || error);
    res.status(500).json({ error: 'Failed to update membership' });
  }
});

module.exports = router;
