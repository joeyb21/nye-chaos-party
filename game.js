const missionLimit = 4;

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function chooseTarget(person, roster) {
  const candidates = shuffle(
    Object.keys(roster).filter((id) => id !== person.id),
  );
  if (!candidates.length) throw Error("Waiting for another guest.");
  // A new arrival gets the next eligible draw, oldest arrival first.
  const arrivals = candidates.filter((id) => !roster[id].hits);
  if (arrivals.length)
    return arrivals.sort((a, b) => roster[a].joined - roster[b].joined)[0];
  const others = candidates.filter((id) => id !== person.current?.target);
  const pool = others.length ? others : candidates;
  const lastSeen = (id) =>
    (person.log || []).map((item) => item.target).lastIndexOf(id);
  return pool.sort(
    (a, b) => roster[a].hits - roster[b].hits || lastSeen(a) - lastSeen(b),
  )[0];
}

function completeAssignment(person, record, roster, deck, counts, changes) {
  const log = [...(person.log || []), record];
  if (log.length === missionLimit) {
    const id = person.current.task;
    if (counts[id]) {
      changes["state/missions/" + id + "/active"] = Math.max(
        0,
        counts[id].active - 1,
      );
    }
    return { id: person.id, round: missionLimit, log };
  }
  const target = chooseTarget(person, roster);
  changes["state/roster/" + target + "/hits"] = roster[target].hits + 1;
  return assign({ ...person, log }, target, deck, counts, changes);
}

// Update aggregate counts in the same revision as the private assignment.
// Counts are shared across late arrivals and simultaneous completions.
function assign(person, target, deck, counts, changes) {
  const log = person.log || [];
  const previous = person.current?.task;
  const tasks = shuffle(Object.keys(deck));
  if (!tasks.length) throw Error("Add at least one mission first.");

  const personal = {};
  for (const entry of log)
    personal[entry.task] = (personal[entry.task] || 0) + 1;
  function update(id, active, draws, starts) {
    const old = counts[id];
    const targets = { ...old?.targets };
    if (draws) targets[target] = (targets[target] || 0) + 1;
    counts[id] = {
      targets,
      active: Math.max(0, (old?.active || 0) + active),
      draws: (old?.draws || 0) + draws,
      starts: (old?.starts || 0) + starts,
    };
    changes["state/missions/" + id] = counts[id];
  }
  if (previous && counts[previous]) update(previous, -1, 0, 0);

  // Shuffle first so equally good choices remain random.
  const options = tasks.filter((id) => tasks.length === 1 || id !== previous);
  options.sort((a, b) => {
    const left = counts[a],
      right = counts[b];
    const starters = previous ? 0 : (left?.starts || 0) - (right?.starts || 0);
    return (
      starters ||
      (left?.targets?.[target] || 0) - (right?.targets?.[target] || 0) ||
      (left?.active || 0) - (right?.active || 0) ||
      (personal[a] || 0) - (personal[b] || 0) ||
      (left?.draws || 0) - (right?.draws || 0)
    );
  });
  const task = options[0];
  update(task, 1, 1, previous ? 0 : 1);
  return {
    ...person,
    round: log.length + 1,
    current: { target, task, ...deck[task] },
  };
}

function initialAssignments(people, roster, deck) {
  const order = shuffle(Object.keys(people));
  if (order.length < 2) throw Error("At least two guests need to join.");
  const changes = {};
  const counts = {};
  for (const [i, key] of order.entries()) {
    const target = people[order[(i + 1) % order.length]].id;
    changes["people/" + key] = assign(
      people[key],
      target,
      deck,
      counts,
      changes,
    );
    changes["state/roster/" + target] = { ...roster[target], hits: 1 };
  }
  return changes;
}

async function compressPhoto(file, maxSize = 1280) {
  if (!file) throw Error("Choose a photo first.");
  const photo = new Image();
  const url = URL.createObjectURL(file);
  try {
    photo.src = url;
    await photo.decode();
    const canvas = document.createElement("canvas");
    for (const max of [1280, 1024, 800, 640, 480]) {
      if (max > maxSize) continue;
      const scale = Math.min(
        1,
        max / Math.max(photo.naturalWidth, photo.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
      canvas
        .getContext("2d")
        .drawImage(photo, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.79);
      if (data.startsWith("data:image/jpeg;") && data.length < 550000)
        return data;
    }
  } catch {
  } finally {
    URL.revokeObjectURL(url);
  }
  throw Error(
    "Could not process this photo. Try a different image or screenshot.",
  );
}
