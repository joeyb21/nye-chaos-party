const [party, host] = location.hash.slice(1).split("/");
const view = document.querySelector("#view");
const error = document.querySelector("#error");
const valid = (value) => /^[0-9a-f]{40}$/.test(value);
const randomKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const base = "https://nye-chaos-jb21-default-rtdb.firebaseio.com/" + party;
let token, player, audioContext;
const escapeText = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
async function request(path, changes, query = "") {
  const response = await fetch(base + path + ".json" + query, {
    cache: "no-store",
    ...(changes ? { method: "PATCH", body: JSON.stringify(changes) } : {}),
  });
  if (response.status === 401 || response.status === 403)
    throw Error("Access denied");
  if (!response.ok) throw Error("Connection failed. Please try again.");
  return response.json();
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
function hidden() {
  view.innerHTML =
    "<article><label>Mission hidden</label><h2>" +
    escapeText(player.name) +
    "</h2></article><button>Show my mission</button>";
  const button = view.querySelector("button");
  button.onclick = () => perform(() => reveal(false), button);
}
async function reveal(first) {
  const [text, done] = await Promise.all([
    request(
      "/deck/" + player.id + "/text",
      null,
      "?orderBy=%22%24key%22&endAt=%22z" + token + "%22",
    ),
    request("/done/" + token),
  ]);
  if (!text?.mission)
    throw Error("Could not load your mission. Refresh to try again.");
  view.innerHTML =
    '<article class="reveal"><label>' +
    (done ? "✦ Completed" : "Your secret mission") +
    "</label><h2>" +
    escapeText(text.mission) +
    '</h2></article><button>Hide mission</button><button class="secondary">' +
    (done ? "Undo completion" : "Mark complete") +
    "</button>";
  if (first) chime();
  const [hide, complete] = view.querySelectorAll("button");
  hide.onclick = hidden;
  complete.onclick = () =>
    perform(async () => {
      await request("", { ["done/" + token]: !done });
      if (complete.isConnected) hidden();
    }, complete);
  if (document.hidden) hidden();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && view.querySelector(".reveal")) hidden();
});
async function draw(name) {
  soundOn();
  if (!/^[\p{L}\p{M}\d '’-]{1,32}$/u.test(name))
    throw Error("Use letters, numbers, spaces, hyphens or apostrophes.");
  for (let attempt = 0; attempt < 12; attempt++) {
    const [pool, taken, existing] = await Promise.all([
      request("/pool"),
      request("/taken"),
      request("/players/" + token),
    ]);
    if (existing) {
      player = existing;
      return hidden();
    }
    if (!pool) throw Error("Check your party link or scan the poster again.");
    const available = Object.keys(pool).filter(
      (id) => pool[id] && !taken?.[id],
    );
    if (!available.length)
      throw Error("All missions claimed. Ask the host to add more.");
    const id = available[Math.floor(Math.random() * available.length)];
    try {
      await request("", {
        ["players/" + token]: { id, name },
        ["names/" + name.toLowerCase()]: token,
        ["claims/" + id]: token,
        ["taken/" + id]: true,
      });
    } catch (e) {
      if (e.message !== "Access denied") throw e;
      if ((await request("/taken/" + id)) || !(await request("/pool/" + id)))
        continue;
      throw Error(
        "Name taken. Use your original browser, or add your last initial if you share a name.",
      );
    }
    player = { id, name };
    hidden();
    return reveal(true);
  }
  throw Error("Lots of people joining. Please try again.");
}
async function guest() {
  const key = "nye-" + party;
  token = localStorage.getItem(key) || randomKey();
  localStorage.setItem(key, token);
  player = await request("/players/" + token);
  if (player) return hidden();
  view.innerHTML =
    '<p>One secret mission. Pull it off tonight without getting caught.</p><form><label for="name">Your name</label><input id="name" maxlength="32" placeholder="First name or nickname" required autocomplete="given-name"><button>Reveal my mission &nbsp; ✦</button></form><small>One per person &nbsp; · &nbsp; No rerolls</small>';
  const form = view.querySelector("form");
  form.onsubmit = (e) => {
    e.preventDefault();
    perform(
      () => draw(form.querySelector("input").value.trim().replace(/ +/g, " ")),
      form.querySelector("button"),
    );
  };
}
async function dashboard() {
  const query = "?orderBy=%22%24key%22&endAt=%22z" + host + "%22";
  const [deck, players, done] = await Promise.all(
    ["deck", "players", "done"].map((path) => request("/" + path, null, query)),
  );
  const assigned = new Map(
    Object.entries(players || {}).map(([key, p]) => [
      p.id,
      { name: p.name, done: done?.[key] },
    ]),
  );
  const tasks = Object.entries(deck);
  const count = tasks.filter(([id, t]) => t.active && !assigned.has(id)).length;
  view.className = "host";
  view.innerHTML =
    "<label>Host dashboard</label><h2>" +
    assigned.size +
    " guests · " +
    count +
    ' available</h2><button class="secondary">Refresh guest list</button>';
  view.querySelector("button").onclick = () => perform(dashboard);
  for (const [id, p] of assigned) {
    const box = document.createElement("article");
    box.textContent =
      p.name +
      (p.done ? " · Completed" : " · Assigned") +
      "\n" +
      deck[id].text.mission;
    view.append(box);
  }
  function editor(id, task) {
    const form = document.createElement("form");
    form.innerHTML =
      "<label>" +
      (task ? (task.active ? "Available" : "Paused") : "New mission") +
      '</label><textarea rows="3" required maxlength="500" aria-label="Mission"></textarea><button>' +
      (task ? "Save changes" : "Add mission") +
      "</button>" +
      (task
        ? '<button type="button" class="secondary">' +
          (task.active ? "Pause mission" : "Activate mission") +
          "</button>"
        : "");
    const field = form.querySelector("textarea");
    field.value = task?.text.mission || "";
    async function save(active) {
      const text = field.value.trim();
      if (
        !text ||
        tasks.some(
          ([other, t]) =>
            other !== id && t.text.mission.toLowerCase() === text.toLowerCase(),
        )
      )
        throw Error("Enter a unique mission.");
      try {
        await request("", {
          ["deck/" + id]: { editor: host, active, text: { mission: text } },
          ["pool/" + id]: active,
        });
      } catch (e) {
        throw Error(
          "Save failed. Refresh to check if someone just claimed this mission.",
        );
      }
      await dashboard();
    }
    function update(active, button) {
      perform(async () => {
        try {
          await save(active);
        } catch (e) {
          alert(e.message);
        }
      }, button);
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      update(task?.active ?? true, form.querySelector("button"));
    };
    if (task)
      form.lastChild.onclick = () => update(!task.active, form.lastChild);
    view.append(form);
  }
  editor(randomKey());
  for (const [id, t] of tasks) if (!assigned.has(id)) editor(id, t);
}
addEventListener("hashchange", () => location.reload());
if (!valid(party) || (host && !valid(host)))
  view.textContent = "Scan the party QR code to join.";
else {
  view.textContent = "Loading…";
  perform(host ? dashboard : guest);
}
