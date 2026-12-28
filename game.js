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

function assign(person, target, deck) {
  const log = person.log || [];
  const keys = shuffle(Object.keys(deck));
  const options =
    keys.length > 1 ? keys.filter((id) => id !== person.current?.task) : keys;
  const uses = (id) => log.filter((item) => item.task === id).length;
  const task = options.sort((a, b) => uses(a) - uses(b))[0];
  if (!task) throw Error("Add at least one mission first.");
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
  for (const [i, key] of order.entries()) {
    const target = people[order[(i + 1) % order.length]].id;
    changes["people/" + key] = assign(people[key], target, deck);
    changes["state/roster/" + target] = { ...roster[target], hits: 1 };
  }
  return changes;
}

async function compressPhoto(file) {
  if (!file) throw Error("Choose a photo first.");
  const photo = new Image();
  const url = URL.createObjectURL(file);
  try {
    photo.src = url;
    await photo.decode();
    const canvas = document.createElement("canvas");
    for (const max of [1280, 1024, 800, 640]) {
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
