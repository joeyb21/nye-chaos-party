const [party, host] = location.hash.slice(1).split("/");
const view = document.querySelector("#view");
const error = document.querySelector("#error");
const valid = (value) => /^[0-9a-f]{40}$/.test(value);
const randomKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const base =
  "https://nye-chaos-jb21-default-rtdb.firebaseio.com/targets/" + party;
let token, audioContext;
const escapeText = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
async function request(path, changes, query = "") {
  const response = await fetch(
    base + path + ".json" + (changes ? "?print=silent" : query),
    {
      cache: "no-store",
      ...(changes ? { method: "PATCH", body: JSON.stringify(changes) } : {}),
    },
  );
  if (response.status === 401 || response.status === 403)
    throw Error("Access denied");
  if (!response.ok) throw Error("Connection failed. Please try again.");
  return changes ? null : response.json();
}
async function perform(action, button) {
  error.textContent = "";
  if (button) button.disabled = true;
  try {
    await action();
  } catch (e) {
    error.textContent = e.message;
  } finally {
    if (button) button.disabled = false;
  }
}
function chime() {
  try {
    navigator.vibrate?.(50);
    if (!audioContext) return;
    for (const [i, f] of [880, 1320, 1760].entries()) {
      const osc = audioContext.createOscillator(),
        gain = audioContext.createGain(),
        t = audioContext.currentTime + i * 0.09;
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(gain).connect(audioContext.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  } catch {}
}
function soundOn() {
  try {
    audioContext ??= new AudioContext();
    audioContext.resume();
  } catch {}
}
const kinds = {
  none: "Tap to complete",
  photo: "Photo or video",
  video: "Video upload",
  text: "Written answer",
  perfume: "Perfume name",
  selfie: "Selfie on target’s phone",
};
const hostQuery = "?orderBy=%22%24key%22&endAt=%22z" + host + "%22";
const getPeople = async () => (await request("/people", null, hostQuery)) || {};
const getPlayer = () => request("/people/" + token);
const getState = () => request("/state");
const getPhase = () => request("/control/phase");
const getDeck = () => request("/control/deck");
let phase,
  gameId,
  revision,
  busy = false,
  refreshing = false;
const el = (id) => document.getElementById(id);
const safe = (value) => escapeText(String(value));
const mission = (task, roster) =>
  safe(task.text).replace(/\[target\]/gi, () => safe(roster[task.target].name));
const action = (node, fn) => (node.onclick = () => run(fn, node));
async function run(fn, button) {
  if (busy) return;
  busy = true;
  await perform(async () => {
    try {
      await fn();
    } catch (e) {
      alert(e.message);
    }
  }, button);
  busy = false;
}
async function commit(build) {
  for (let n = 0; n < 30; n++) {
    const state = await getState();
    if (state.gameId !== gameId) {
      await display();
      return;
    }
    state.roster ??= {};
    const changes = await build(state);
    if (!changes) return;
    changes["state/rev"] = state.rev + 1;
    if (host) {
      const stamp = randomKey();
      changes["control/stamp"] = stamp;
      changes["auth/" + host] = stamp;
    }
    try {
      await request("", changes);
      return;
    } catch (e) {
      if (e.message !== "Access denied" || (await getState()).rev === state.rev)
        throw e;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 150));
    }
  }
  throw Error("The lobby is busy. Please try again.");
}
function welcome() {
  view.innerHTML = `
  <p>One guest. One secret mission.<br>Pull it off to get your next target.</p>
  <form>
    <label for="name">Your name</label>
    <input id="name" placeholder="First name or nickname" autocomplete="given-name" required maxlength="32">
    <fieldset>
      <legend>Your selfie</legend>
      <div class="selfie-input">
        <img id="preview" alt="Selfie preview" hidden>
        <div>
          <button type="button" class="secondary" id="camera">Take a selfie</button>
          <button type="button" id="gallery">Choose a photo</button>
        </div>
      </div>
      <input id="front" hidden type="file" accept="image/*" capture="user">
      <input id="file" hidden type="file" accept="image/*">
      <div id="selfie-note" role="status">Your photo appears on target cards and on the final podium if you place in the top three.</div>
    </fieldset>
    <button type="submit">Join the party ✦</button>
  </form>
  <small>Evidence is shared at the reveal and saved with the game</small>`;
  const submit = view.querySelector("button[type=submit]");
  const preview = el("preview");
  const note = el("selfie-note");
  let selection = 0;
  for (const [button, input] of [
    ["camera", "front"],
    ["gallery", "file"],
  ]) {
    const picker = el(input);
    el(button).onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      const attempt = ++selection;
      submit.disabled = true;
      note.textContent = "Preparing your selfie…";
      try {
        const data = await compressPhoto(file, 640);
        if (attempt !== selection) return;
        preview.src = data;
        preview.hidden = false;
        el("camera").textContent = "Retake selfie";
        note.textContent =
          "Your photo appears on target cards and on the final podium if you place in the top three.";
      } catch (e) {
        if (attempt === selection) note.textContent = e.message;
      } finally {
        picker.value = "";
        if (attempt === selection) submit.disabled = false;
      }
    };
  }
  view.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    if (preview.hidden) {
      note.textContent = "Take a selfie or choose a photo to join.";
      el("camera").focus();
      return;
    }
    soundOn();
    run(() => join(preview.src), submit);
  };
}
async function join(image) {
  const name = el("name").value.trim().replace(/\s+/g, " ");
  if (!name) throw Error("Enter your name.");
  const id = randomKey();
  await commit(async ({ roster, rev, missions = {} }) => {
    const [mode, existing] = await Promise.all([getPhase(), getPlayer()]);
    if (existing || mode === "ended") return;
    if (
      Object.values(roster).some(
        (p) => p.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw Error(
        "Name taken. Reopen your original browser, or add your last initial.",
      );
    const updates = {
      ["state/roster/" + id]: { name, hits: 0, joined: rev + 1 },
      ["portraits/" + id]: { image },
    };
    let person = { id };
    if (mode === "live") {
      const target = chooseTarget(person, roster);
      person = assign(person, target, await getDeck(), missions, updates);
      updates["state/roster/" + target + "/hits"] = roster[target].hits + 1;
    }
    updates["people/" + token] = person;
    return updates;
  });
  await display(true);
}
function hide(person, roster) {
  view.innerHTML =
    "<article><label>Mission hidden</label><h2>" +
    safe(roster[person.id].name) +
    "</h2></article><button>Show my mission</button>";
  view.querySelector("button").onclick = () => showMission(person, roster);
}
async function showPortrait(target, card) {
  const img = document.createElement("img");
  img.className = "portrait";
  img.alt = "Your target";
  try {
    const data = await request(
      "/portraits/" + target,
      null,
      "?orderBy=%22%24key%22&startAt=%22" + token + "%22",
    );
    if (!data?.image?.startsWith("data:image/jpeg;base64,")) return;
    img.src = data.image;
    await img.decode();
    if (card.isConnected) card.querySelector("h2").before(img);
  } catch {
    if (!card.isConnected) return;
    const retry = document.createElement("button");
    retry.className = "secondary";
    retry.textContent = "Retry target photo";
    retry.onclick = () => {
      retry.remove();
      showPortrait(target, card);
    };
    card.querySelector("h2").before(retry);
  }
}
function showMission(person, roster) {
  const current = person.current;
  const photo = current.kind === "photo";
  const videoRequired = current.kind === "video";
  const last = person.round === missionLimit;
  const written = ["text", "perfume"].includes(current.kind);
  let evidence = "";
  if (written)
    evidence =
      '<label for="proof">' +
      (current.kind === "perfume" ? "Name of perfume" : "Your answer") +
      '</label><input type="text" required maxlength="240" id="proof">';
  if (current.kind === "selfie")
    evidence =
      "<p>Leave the selfie on their phone. You’ll show it together at the reveal.</p>";
  evidence += photo
    ? '<label for="attachment">Photo or video</label><input type="file" id="attachment" accept="image/*,video/mp4,video/webm,video/quicktime,.mov" required>'
    : '<label for="attachment">' +
      (videoRequired ? "Video evidence" : "Video (optional)") +
      '</label><input type="file" id="attachment" accept="video/mp4,video/webm,video/quicktime,.mov"' +
      (videoRequired ? " required" : "") +
      ">";
  evidence +=
    "<small>Videos up to 20 MB · Evidence is shared at the reveal</small>";
  view.innerHTML =
    '<article class="reveal"><label>Your target · Mission ' +
    person.round +
    " of " +
    missionLimit +
    "</label><h2>" +
    safe(roster[current.target].name) +
    "</h2><div>" +
    mission(current, roster) +
    '</div></article><button id="hide" class="secondary">Hide mission</button><form>' +
    evidence +
    "<button>" +
    (written || photo || videoRequired
      ? "Submit evidence"
      : "Mission complete") +
    (last ? " & finish" : " & get next target") +
    "</button></form>";
  const card = view.querySelector("article");
  showPortrait(current.target, card);
  el("hide").onclick = () => {
    card.hidden = true;
    el("hide").hidden = true;
    view.querySelector("form").hidden = true;
    const show = document.createElement("button");
    show.textContent = "Show my mission";
    show.onclick = () => {
      card.hidden = false;
      el("hide").hidden = false;
      view.querySelector("form").hidden = false;
      show.remove();
    };
    view.prepend(show);
  };
  view.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    soundOn();
    run(async () => {
      const proof = el("proof");
      const answer = written ? proof.value.trim() : "";
      if (written && !answer) throw Error("Enter an answer.");
      const file = el("attachment").files[0];
      const image =
        file && photo && file.type.startsWith("image/")
          ? await compressPhoto(file)
          : null;
      const video = file && !image ? await encodeClip(file) : null;
      const mediaId = file ? randomKey() : null;
      const submit = e.target.querySelector("button");
      const original = submit.textContent;
      if (video) submit.textContent = "Uploading video…";
      try {
        await commit(async ({ roster, missions = {} }) => {
          const [mode, latest, deck] = await Promise.all([
            getPhase(),
            getPlayer(),
            getDeck(),
          ]);
          if (
            mode !== "live" ||
            latest?.id !== person.id ||
            !latest.current ||
            latest.round !== person.round ||
            (latest.log?.length || 0) >= missionLimit
          )
            return;
          const record = { ...current };
          if (answer) record.answer = answer;
          if (image) record.photo = mediaId;
          if (video) record.video = mediaId;
          const result = {};
          result["people/" + token] = completeAssignment(
            latest,
            record,
            roster,
            deck,
            missions,
            result,
          );
          if (image) result["photos/" + mediaId] = image;
          if (video) result["videos/" + mediaId] = video;
          return result;
        });
        await display(!document.hidden && !card.hidden);
      } finally {
        submit.textContent = original;
      }
    }, e.target.querySelector("button"));
  };
}
function lobby(roster, person) {
  view.innerHTML =
    "<article><label>In the lobby</label><h2>You’re in, " +
    safe(roster[person.id].name) +
    "</h2>Waiting for the host to start. You can reopen this link on this browser anytime.</article><p>" +
    Object.keys(roster).length +
    " joined · " +
    Object.values(roster)
      .map((p) => safe(p.name))
      .join(" · ") +
    "</p>";
}
function listGuests(roster, people) {
  const names = Object.values(roster);
  el("guests").innerHTML = "<h2>" + names.length + " joined</h2>";
  for (const [key, p] of Object.entries(people)) {
    const row = document.createElement("div");
    row.className = "guest";
    const info = roster[p.id];
    if (!info) continue;
    const name = document.createElement("span");
    name.textContent = info.name;
    row.append(name);
    if (phase === "lobby") {
      const remove = document.createElement("button");
      remove.className = "secondary";
      remove.textContent = "Remove";
      action(remove, async () => {
        if (!confirm("Remove " + info.name + " from the lobby?")) return;
        await commit(async () => {
          if ((await getPhase()) !== "lobby")
            throw Error("Game already started.");
          return {
            ["state/roster/" + p.id]: null,
            ["people/" + key]: null,
          };
        });
        await refreshRoster();
      });
      row.append(remove);
    } else
      row.append(
        document.createTextNode(
          (p.log?.length || 0) +
            "/" +
            missionLimit +
            " done · targeted " +
            info.hits +
            "×",
        ),
      );
    el("guests").append(row);
  }
  if (phase === "lobby") el("change").disabled = names.length < 2;
}
async function refreshRoster() {
  const state = await getState();
  const people = await getPeople();
  if (el("guests")) {
    listGuests(state.roster || {}, people);
    revision = state.rev;
  }
}
function editTask(id, task) {
  const form = document.createElement("form");
  form.innerHTML =
    "<label>" +
    (task ? "Mission" : "Add a mission") +
    '</label><textarea aria-label="Mission" rows="3" required maxlength="500" placeholder="Get [target] to …"></textarea><label>Evidence<select>' +
    Object.entries(kinds)
      .map(
        ([key, title]) => '<option value="' + key + '">' + title + "</option>",
      )
      .join("") +
    "</select></label><button>" +
    (task ? "Save changes" : "Add mission") +
    "</button>" +
    (task ? '<button class="secondary" type="button">Delete</button>' : "") +
    '<div role="status"></div>';
  const field = form.querySelector("textarea"),
    select = form.querySelector("select"),
    status = form.lastChild;
  field.value = task?.text || "";
  select.value = task?.kind || "none";
  form.oninput = () => (status.textContent = "Unsaved changes");
  async function save(remove) {
    const text = field.value.trim(),
      kind = select.value;
    if (!remove && !text) throw Error("Enter a mission.");
    const key = id || randomKey();
    await commit(async () => {
      const [deck, mode] = await Promise.all([getDeck(), getPhase()]);
      if (mode === "ended") throw Error("This game has ended.");
      if (id && (deck[id]?.text !== task.text || deck[id]?.kind !== task.kind))
        throw Error(
          "This mission changed elsewhere. Refresh to see the latest version.",
        );
      if (remove && Object.keys(deck).length === 1)
        throw Error("Keep at least one mission.");
      if (
        !remove &&
        Object.entries(deck).some(
          ([other, t]) =>
            other !== key && t.text.toLowerCase() === text.toLowerCase(),
        )
      )
        throw Error("That mission already exists.");
      return { ["control/deck/" + key]: remove ? null : { text, kind } };
    });
    if (remove) form.remove();
    else if (id) {
      task = { text, kind };
      status.textContent = "Saved ✓";
    } else {
      form.after(editTask(key, { text, kind }));
      field.value = "";
      select.value = "none";
      status.textContent = "Mission added ✓";
    }
    el("count").textContent = el("editors").childElementCount - 1 + " missions";
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    run(() => save(false), form.querySelector("button"));
  };
  if (task)
    action(form.querySelector(".secondary"), async () => {
      if (confirm("Delete this mission from future draws?")) await save(true);
    });
  return form;
}
function revealChanges(roster, people) {
  const reveal = Object.values(people).map(({ id, log, current }) => ({
    id,
    log: log || [],
    current: log?.length >= missionLimit ? null : current,
  }));
  const podium = Object.fromEntries(
    rankPlayers(roster, reveal)
      .slice(0, 3)
      .map((p) => [p.id, true]),
  );
  const evidence = {};
  for (const person of reveal) {
    for (const item of person.log) {
      if (item.photo) evidence[item.photo] = true;
      if (item.video) evidence[item.video] = true;
    }
  }
  return {
    "control/reveal": reveal,
    "control/podium": podium,
    "control/evidence": evidence,
  };
}

// Commit the outgoing game and its replacement together. The revision guard
// retries if a guest submits evidence while the host is switching games.
async function switchGame(saved) {
  const key = randomKey();
  const path = "history/" + host;
  await commit(async ({ roster, missions, rev }) => {
    const [mode, deck, people] = await Promise.all([
      getPhase(),
      getDeck(),
      getPeople(),
    ]);
    const snapshot = {
      phase: mode,
      deck,
      people,
      roster,
      revision: rev,
      missions: missions || {},
    };
    const summary = {
      at: { ".sv": "timestamp" },
      phase: mode,
      players: Object.keys(people).length,
      completed: Object.values(people).reduce(
        (n, p) => n + (p.log?.length || 0),
        0,
      ),
      reason: saved ? "restore" : "restart",
    };
    const next = saved || { phase: "lobby", deck };
    return {
      [path + "/index/" + key]: summary,
      [path + "/games/" + key]: snapshot,
      "state/gameId": key,
      "state/roster": next.roster || null,
      "state/missions": next.missions || null,
      people: next.people || null,
      "control/phase": next.phase,
      "control/deck": next.deck,
      ...(next.phase === "ended"
        ? revealChanges(next.roster, next.people)
        : {
            "control/reveal": null,
            "control/podium": null,
            "control/evidence": null,
          }),
    };
  });
  await display();
  window.scrollTo(0, 0);
}

async function gameHistory() {
  const path = "/history/" + host;
  const index = (await request(path + "/index")) || {};
  const dialog = document.createElement("dialog");
  dialog.id = "history";
  dialog.setAttribute("aria-labelledby", "history-title");
  dialog.innerHTML =
    '<header><h2 id="history-title">Game history</h2><button class="secondary">Close</button></header>';
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  const entries = Object.entries(index).sort(([, a], [, b]) => b.at - a.at);
  if (!entries.length)
    dialog.append("Your first saved game will appear here when you restart.");
  for (const [id, summary] of entries) {
    const row = document.createElement("article");
    const time = new Date(summary.at).toLocaleString();
    const label = {
      lobby: "Lobby",
      live: "In progress",
      ended: "Final reveal",
    }[summary.phase];
    row.innerHTML =
      "<label></label><div></div><p></p><button>Restore game</button>";
    row.querySelector("label").textContent =
      label + " · Before " + summary.reason;
    row.querySelector("div").textContent = time;
    row.querySelector("p").textContent =
      summary.players + " joined · " + summary.completed + " completed";
    action(row.querySelector("button"), async () => {
      if (
        !confirm(
          "Restore the game saved " +
            time +
            "? The current game will be saved first. Everyone will switch to the restored game and its mission list.",
        )
      )
        return;
      const saved = await request(path + "/games/" + id);
      if (!saved?.deck || !saved.phase)
        throw Error("Could not load that game. Please try again.");
      await switchGame(saved);
      dialog.close();
    });
    dialog.append(row);
  }
  document.body.append(dialog);
  dialog.showModal();
}
function hostControls() {
  el("history")?.close();
  let bar = el("host-controls");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "host-controls";
    document.body.append(bar);
  }
  bar.innerHTML =
    '<button id="saved-games" class="secondary">Game history</button><button id="restart" class="secondary">Restart game</button><button id="end">End game & reveal</button>';
  el("end").disabled = phase !== "live";
  if (phase === "ended") el("end").textContent = "Game ended";
  action(el("end"), () => changePhase(false));
  action(el("saved-games"), gameHistory);
  action(el("restart"), async () => {
    if (
      !confirm(
        "Save this game to Game history and restart with an empty lobby? Your saved missions and QR code stay the same.",
      )
    )
      return;
    await switchGame();
  });
}
async function admin(state) {
  const [people, deck] = await Promise.all([getPeople(), getDeck()]);
  const waiting = phase === "lobby";
  view.className = "host";
  view.innerHTML =
    "<label>Host · " +
    (waiting ? "Lobby" : "Game in progress") +
    '</label><div id="guests"></div>' +
    (waiting ? '<button id="change">Start game</button>' : "") +
    '<a class="tv-link" target="_blank" rel="noopener noreferrer" href="tv.html#' +
    party +
    '">Open TV display ↗</a><h2 id="count">' +
    Object.keys(deck).length +
    ' missions</h2><p>Use [target] for the guest’s name. Saved edits apply to future draws.</p><div id="editors"></div>';
  listGuests(state.roster || {}, people);
  el("editors").append(editTask());
  for (const [id, t] of Object.entries(deck))
    el("editors").append(editTask(id, t));
  hostControls();
  if (waiting) action(el("change"), () => changePhase(true));
}
async function changePhase(waiting) {
  const unsaved = [...view.querySelectorAll("[role=status]")].some(
    (s) => s.textContent === "Unsaved changes",
  );
  if (waiting && unsaved) throw Error("Save your edits first.");
  if (
    !confirm(
      waiting
        ? "Start now? Late arrivals can still join."
        : (unsaved ? "Unsaved edits will be lost. " : "") +
            "End the game and share all missions and submitted evidence with everyone who has the party link? This is final.",
    )
  )
    return;
  await commit(async ({ roster }) => {
    const [mode, all, tasks] = await Promise.all([
      getPhase(),
      getPeople(),
      getDeck(),
    ]);
    if (mode !== phase) return;
    if (waiting)
      return {
        ...initialAssignments(all, roster, tasks),
        "control/phase": "live",
      };
    return { "control/phase": "ended", ...revealChanges(roster, all) };
  });
  await display(true);
  window.scrollTo(0, 0);
}
function finalReveal(roster, people, index = 0) {
  view.className = "";
  const p = people[index];
  view.innerHTML =
    "<label>Final reveal · " +
    (index + 1) +
    " of " +
    people.length +
    "</label><h2>" +
    safe(roster[p.id].name) +
    '</h2><div class="nav"><button class="secondary">Previous</button><button>Next guest</button></div><button class="secondary" id="scores">Leaderboard</button><div id="story"></div>';
  const [prev, next] = view.querySelectorAll("button");
  el("scores").onclick = () => {
    const back = document.createElement("button");
    back.textContent = "Back to reveal";
    back.className = "secondary";
    back.onclick = () => finalReveal(roster, people, index);
    view.replaceChildren(
      back,
      buildLeaderboard(roster, people, (player) => {
        finalReveal(
          roster,
          people,
          people.findIndex((p) => p.id === player.id),
        );
        view.scrollIntoView();
      }),
    );
  };
  prev.disabled = index === 0;
  next.disabled = index === people.length - 1;
  prev.onclick = () => finalReveal(roster, people, index - 1);
  next.onclick = () => finalReveal(roster, people, index + 1);
  for (const item of [...(p.log || []), p.current].filter(Boolean)) {
    const done = item !== p.current;
    const card = document.createElement("article");
    card.innerHTML =
      "<label>" +
      (done ? "Completed" : "Unfinished") +
      " · " +
      safe(roster[item.target].name) +
      "</label><div>" +
      mission(item, roster) +
      "</div>";
    if (item.answer) card.innerHTML += "<h2>" + safe(item.answer) + "</h2>";
    if (done && item.kind === "selfie")
      card.innerHTML +=
        "<p>Time to check " +
        safe(roster[item.target].name) +
        "’s camera roll together.</p>";
    if (valid(item.photo)) {
      const img = new Image();
      img.alt = "Submitted photo";
      const retry = document.createElement("button");
      retry.textContent = "Load photo";
      async function load() {
        retry.hidden = true;
        try {
          const data = await request("/photos/" + item.photo);
          if (!data?.startsWith("data:image/jpeg;base64,")) throw Error();
          img.src = data;
        } catch {
          retry.hidden = false;
        }
      }
      retry.onclick = load;
      card.append(img, retry);
      load();
    }
    if (valid(item.video)) card.append(videoEvidence(item.video, request));
    el("story").append(card);
  }
}
async function display(fresh = false) {
  const [mode, state] = await Promise.all([getPhase(), getState()]);
  if (!mode || !state) throw Error("Check your party link.");
  const roster = state.roster || {};
  if (!host && mode === "lobby") localStorage.removeItem("started-" + party);
  gameId = state.gameId;
  phase = mode;
  revision = state.rev;
  if (phase === "ended") {
    try {
      if (host) {
        await getPeople();
        hostControls();
      }
      return finalReveal(roster, await request("/control/reveal"));
    } catch (err) {
      phase = null;
      throw err;
    }
  }
  if (host) return admin(state);
  const person = await getPlayer();
  if (!person) return welcome();
  if (!roster[person.id]) return display(fresh);
  if (phase === "lobby") return lobby(roster, person);
  if (person.log?.length >= missionLimit) {
    view.innerHTML =
      '<article class="reveal"><label>✦ All missions complete ✦</label><h2>' +
      person.log.length +
      " completed</h2>Your missions are saved. Come back for the reveal when the host ends the game.</article>";
    if (fresh && !document.hidden) chime();
    return;
  }
  if (!person.current) throw Error("Refresh to load your assignment.");
  if (fresh && !document.hidden) {
    localStorage.setItem("started-" + party, "yes");
    chime();
    showMission(person, roster);
  } else hide(person, roster);
}
async function check() {
  if (document.hidden || busy || refreshing) return;
  refreshing = true;
  try {
    const [mode, activeGame] = await Promise.all([
      getPhase(),
      request("/state/gameId"),
    ]);
    if (busy) return;
    if ((activeGame ?? undefined) !== gameId) {
      await display(true);
      window.scrollTo(0, 0);
    } else if (mode !== phase) {
      if (!host && mode === "live" && el("name") && !(await getPlayer()))
        phase = mode;
      else await display(true);
    } else if (host || mode === "lobby") {
      const rev = await request("/state/rev");
      if (rev !== revision && !busy) {
        if (host) await refreshRoster();
        else if (!el("name")) await display();
      }
    }
    error.textContent = "";
  } catch {
    error.textContent = "Reconnecting…";
  } finally {
    refreshing = false;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    const button = el("hide");
    if (button && !button.hidden) button.click();
  } else check();
});
async function start() {
  if (!valid(party) || (host && !valid(host))) {
    view.textContent = "Scan the party QR code to join.";
    return;
  }
  if (!host) {
    const storage = "nye-" + party;
    token = localStorage.getItem(storage) || randomKey();
    localStorage.setItem(storage, token);
  }
  view.textContent = "Loading…";
  const firstLive = !host && !localStorage.getItem("started-" + party);
  await display(firstLive);

  setInterval(check, 5000);
}
addEventListener("hashchange", () => location.reload());
start().catch(() => {
  view.textContent = "Could not open the party. Check your link and refresh.";
});
