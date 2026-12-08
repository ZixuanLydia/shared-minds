(() => {
  const fingerBases = [5, 9, 13, 17];
  const clamp = value => Math.max(0, Math.min(1, value));

  function distance(first, second) {
    return Math.hypot(second.x - first.x, second.y - first.y, second.z - first.z);
  }

  function fingerOpenness(points, base, palmScale) {
    const knuckle = points[base];
    const firstJoint = points[base + 1];
    const secondJoint = points[base + 2];
    const tip = points[base + 3];
    const firstLength = distance(knuckle, firstJoint);
    const secondLength = distance(firstJoint, secondJoint);
    const thirdLength = distance(secondJoint, tip);
    if (Math.min(firstLength, secondLength, thirdLength) < palmScale * 0.025) return null;

    const alignment = (
      (firstJoint.x - knuckle.x) * (secondJoint.x - firstJoint.x) +
      (firstJoint.y - knuckle.y) * (secondJoint.y - firstJoint.y) +
      (firstJoint.z - knuckle.z) * (secondJoint.z - firstJoint.z)
    ) / (firstLength * secondLength);
    const reach = distance(knuckle, tip) / (firstLength + secondLength + thirdLength);

    // Straight fingers have aligned segments and reach their full chain length.
    // These margins let a relaxed palm reach 1 and a folded fist reach 0.
    const straightness = clamp((alignment + 0.45) / 1.4);
    const extension = clamp((reach - 0.38) / 0.56);
    return straightness * 0.6 + extension * 0.4;
  }

  function openness(points) {
    if (!Array.isArray(points) || points.length !== 21) return null;
    for (let index = 0; index < points.length; index++) {
      const point = points[index];
      if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) return null;
    }

    const palmScale = (distance(points[0], points[9]) + distance(points[5], points[17])) / 2;
    if (!Number.isFinite(palmScale) || palmScale < 0.00001) return null;

    let total = 0;
    for (const base of fingerBases) {
      const amount = fingerOpenness(points, base, palmScale);
      if (amount === null) return null;
      total += amount;
    }
    const amount = clamp((total / fingerBases.length - 0.06) / 0.88);
    return amount * amount * (3 - 2 * amount);
  }

  const palmIndices = [0, 5, 9, 13, 17];

  function measure(points) {
    const amount = openness(points);
    if (amount === null) return null;
    const palm = palmIndices.reduce((sum, index) => ({
      x: sum.x + points[index].x / 5,
      y: sum.y + points[index].y / 5,
      z: sum.z + points[index].z / 5
    }), { x: 0, y: 0, z: 0 });
    // Averaging palm length and width is less fragile than width alone when
    // a palm turns partly sideways. All contact lengths use this same scale.
    const scale = (distance(points[0], points[9]) + distance(points[5], points[17])) / 2;
    const fingers = fingerBases.map(base => ({
      amount: fingerOpenness(points, base, scale),
      reach: distance(points[base], points[base + 3]) / scale,
      fromPalm: distance(points[base + 3], palm) / scale
    }));
    let angle = Math.atan2(points[17].y - points[5].y, points[17].x - points[5].x);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    return {
      points, openness: amount, palmX: clamp(1 - palm.x), palmY: clamp(palm.y),
      tilt: Math.max(-.35, Math.min(.35, -angle)),
      fist: fingers.every(finger => finger.amount < .25 && finger.reach < .55),
      contacts: [8, 12].map((tip, index) => ({
        finger: index === 0 ? "index" : "middle", tip,
        distance: distance(points[4], points[tip]) / scale,
        // A tucked thumb touching curled fingertips is still a fist. A
        // deliberate pinch needs a visible fingertip outside the closed palm.
        deliberate: fingers[index].reach > .38 &&
          (fingers[index].amount > .12 || fingers[index].fromPalm > .72),
        x: clamp(1 - (points[4].x + points[tip].x) / 2),
        y: clamp((points[4].y + points[tip].y) / 2)
      }))
    };
  }

  function createTracker(settings = {}) {
    const startDistance = .36, releaseDistance = .56;
    const dwell = settings.dwell ?? 85;
    const releaseDwell = settings.releaseDwell ?? 65;
    const lossGrace = settings.lossGrace ?? 220;
    const identityLifetime = 850;
    let tracks = [], serial = 0, primaryId = null;

    function assign(observations, now) {
      const available = tracks.filter(track => now - track.lastSeen <= identityLifetime);
      // Exhaustive matching for at most two hands avoids detector-order swaps.
      let best = { cost: Infinity, pairs: [] };
      function visit(index, used, cost, pairs) {
        if (index === observations.length) {
          if (cost < best.cost) best = { cost, pairs: pairs.slice() };
          return;
        }
        visit(index + 1, used, cost + .32, [...pairs, null]);
        const hand = observations[index];
        for (const track of available) {
          if (used.has(track.id)) continue;
          const elapsed = Math.min(150, Math.max(0, now - track.lastSeen));
          const predictedX = track.palmX + track.vx * elapsed;
          const predictedY = track.palmY + track.vy * elapsed;
          const separation = Math.hypot(hand.palmX - predictedX, hand.palmY - predictedY);
          if (separation > .42) continue;
          const labelPenalty = hand.handedness && track.handedness &&
            hand.handedness !== track.handedness ? .14 : 0;
          visit(index + 1, new Set([...used, track.id]), cost + separation + labelPenalty,
            [...pairs, track]);
        }
      }
      visit(0, new Set(), 0, []);
      return best.pairs;
    }

    function update(input, now) {
      const entries = Array.isArray(input) && input[0]?.x !== undefined
        ? [{ landmarks: input }] : input?.hands ?? [];
      const observations = entries.slice(0, 2).map(entry => {
        const measured = measure(entry.landmarks ?? entry.points);
        return measured && { ...measured, handedness: entry.handedness ?? null };
      }).filter(Boolean);
      tracks = tracks.filter(track => now - track.lastSeen <= identityLifetime);
      // Release is an observed transition, never inferred from an absent hand.
      for (const track of tracks) track.releaseConfirmed = false;
      const matches = assign(observations, now);
      const seen = new Set();
      observations.forEach((hand, index) => {
        let track = matches[index];
        if (!track) {
          track = { id: `hand-${++serial}`, lastSeen: now, at: now, vx: 0, vy: 0,
            x: clamp(1 - hand.points[8].x), y: clamp(hand.points[8].y),
            aimX: clamp(1 - hand.points[8].x), aimY: clamp(hand.points[8].y),
            palmX: hand.palmX, palmY: hand.palmY, grabbing: false,
            pinch: 0, pinchFinger: null, pendingFinger: null, pendingAt: null,
            releaseAt: null, releaseConfirmed: false, handedness: hand.handedness };
          tracks.push(track);
        }
        const interval = Math.max(1, now - track.lastSeen);
        const reappeared = now - track.lastSeen > lossGrace;
        if (reappeared) {
          track.grabbing = false;
          track.pinchFinger = track.pendingFinger = null;
          track.pendingAt = track.releaseAt = null;
        }
        track.vx = (hand.palmX - track.palmX) / interval;
        track.vy = (hand.palmY - track.palmY) / interval;
        const locked = hand.contacts.find(contact => contact.finger === track.pinchFinger);
        // One contact vocabulary avoids alternating index/middle candidates
        // resetting confirmation or interpreting the wrong finger as a grab.
        const candidate = locked ?? hand.contacts.find(contact => contact.finger === "index" && contact.deliberate &&
          contact.distance < startDistance) ?? null;
        if (track.grabbing) {
          // Folding into a fist is not a deliberate release. Require a visible,
          // separated index/thumb contact through the release dwell instead.
          if (candidate?.deliberate && !hand.fist && candidate.distance > releaseDistance) {
            track.releaseAt ??= now;
            if (now - track.releaseAt >= releaseDwell) {
              track.grabbing = false;
              track.pinchFinger = null;
              track.pendingFinger = null;
              track.pendingAt = null;
              track.releaseAt = null;
              track.releaseConfirmed = true;
            }
          } else track.releaseAt = null;
        } else if (candidate?.deliberate && candidate.distance < startDistance && !hand.fist) {
          if (track.pendingFinger !== candidate.finger) {
            track.pendingFinger = candidate.finger;
            track.pendingAt = now;
          }
          if (now - track.pendingAt >= dwell) {
            track.grabbing = true;
            track.pinchFinger = candidate.finger;
            track.releaseAt = null;
          }
        } else {
          track.pendingFinger = null;
          track.pendingAt = null;
        }
        const contact = hand.contacts.find(item => item.finger === track.pinchFinger) ??
          (track.pendingFinger ? candidate : null);
        const aim = { x: clamp(1 - hand.points[8].x), y: clamp(hand.points[8].y) };
        // Before capture, keep the pointing cursor on the index tip so the
        // scene can lock the highlighted flower without a midpoint jump.
        const target = track.grabbing && contact ? contact : aim;
        const alpha = reappeared ? 1 : 1 - Math.exp(-interval / 45);
        track.aimX += (aim.x - track.aimX) * alpha;
        track.aimY += (aim.y - track.aimY) * alpha;
        track.x += (target.x - track.x) * alpha;
        track.y += (target.y - track.y) * alpha;
        track.pinch = track.grabbing ? Math.max(.76, clamp((.70 - (contact?.distance ?? .70)) / .58)) :
          candidate?.deliberate && !hand.fist ? Math.min(.70, clamp((.70 - candidate.distance) / .58)) : 0;
        Object.assign(track, { palmX: hand.palmX, palmY: hand.palmY,
          openness: hand.openness, tilt: hand.tilt, fist: hand.fist,
          pinchUncertain: Boolean(track.grabbing && (hand.fist || !contact?.deliberate)),
          handedness: hand.handedness ?? track.handedness, lastSeen: now, at: now, tracking: true });
        seen.add(track.id);
      });
      for (const track of tracks) {
        if (seen.has(track.id)) continue;
        track.tracking = false;
        track.pendingFinger = null;
        track.pendingAt = null;
        track.releaseAt = null;
        if (now - track.lastSeen > lossGrace) {
          track.grabbing = false;
          track.pinch = 0;
          track.pinchFinger = null;
        }
      }
      const hands = tracks.filter(track => now - track.lastSeen <= lossGrace)
        .sort((a, b) => Number(b.tracking) - Number(a.tracking) || a.id.localeCompare(b.id))
        .slice(0, 2).map(track => ({
        id: track.id, x: track.x, y: track.y, palmX: track.palmX, palmY: track.palmY,
        aimX: track.aimX, aimY: track.aimY,
        openness: track.openness, pinch: track.pinch, grabbing: track.grabbing,
        pinchFinger: track.pinchFinger, tilt: track.tilt, fist: track.fist,
        pinchPending: Boolean(track.tracking && !track.grabbing && track.pendingFinger),
        pinchReleasing: Boolean(track.tracking && track.grabbing && track.releaseAt !== null),
        pinchUncertain: Boolean(track.grabbing && track.pinchUncertain),
        pinchState: track.grabbing ? track.releaseAt !== null ? "releasing" : "held"
          : track.tracking && track.pendingFinger ? "pending" : "open",
        releaseConfirmed: Boolean(track.tracking && track.releaseConfirmed),
        handedness: track.handedness, tracking: track.tracking,
        lastSeen: track.lastSeen, at: now
      }));
      if (!hands.some(hand => hand.id === primaryId)) primaryId = hands[0]?.id ?? null;
      const primary = hands.find(hand => hand.id === primaryId);
      return primary ? { ...primary, hands, at: now } : null;
    }

    return { update, reset() { tracks = []; primaryId = null; } };
  }

  window.GardenHandShape = { openness, measure, createTracker };
})();
