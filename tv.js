const element = (id) => document.getElementById(id);
const party = location.hash.slice(1).split("/")[0];
const database =
  "https://nye-chaos-jb21-default-rtdb.firebaseio.com/targets/" + party;
let slides = [];
let revealedGame;
let current = 0;
let paused = false;
let slideTimer, controlsTimer, pollTimer;
let checking = false;

function fit() {
  document.documentElement.style.setProperty(
    "--fit",
    Math.min(innerWidth / 1920, innerHeight / 1080),
  );
}
function poster() {
  const qr = qrcode(0, "Q");
  const guest = new URL("./", location.href);
  guest.hash = party;
  qr.addData(guest.href);
  qr.make();
  element("code").src = qr.createDataURL(12, 48);
}
async function read(path) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 10000);
  try {
    const response = await fetch(database + path + ".json", {
      cache: "no-store",
      signal: abort.signal,
    });
    if (!response.ok) throw Error();
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
async function checkPhase() {
  if (checking) return;
  checking = true;
  clearTimeout(pollTimer);
  try {
    const phase = await read("/control/phase");
    if (!phase) throw Error();
    element("notice").textContent = "";
    const activeGame = phase === "ended" ? await read("/state/gameId") : null;
    if (slides.length && phase === "ended" && activeGame === revealedGame)
      return;
    if (slides.length) {
      clearTimeout(slideTimer);
      slides = [];
      element("standing").replaceChildren();
      element("standing").hidden = true;
      element("rankToggle").hidden = true;
      element("rankToggle").textContent = "Leaderboard";
      paused = false;
      element("pause").textContent = "Pause";
      element("photo").removeAttribute("src");
      for (const id of ["position", "guest", "task", "result", "answer"])
        element(id).textContent = "";
      element("show").hidden = true;
      element("playback").hidden = true;
      element("poster").hidden = false;
    }
    if (phase !== "ended") return;
    revealedGame = activeGame;
    const [roster, people] = await Promise.all([
      read("/state/roster"),
      read("/control/reveal"),
    ]);
    const entries = [];
    people.forEach((person, i) => {
      const tasks = [...(person.log || []), person.current];
      tasks.forEach((item, j) => {
        const target = roster[item.target].name;
        entries.push({
          name: roster[person.id].name,
          position:
            "Guest " +
            (i + 1) +
            " / " +
            people.length +
            "   ✦   Mission " +
            (j + 1) +
            " / " +
            tasks.length,
          result:
            (item === person.current ? "Unfinished" : "Completed") +
            " · " +
            target,
          task: item.text.replace(/\[target\]/gi, () => target),
          answer:
            item.answer ||
            (item.kind === "selfie" && item !== person.current
              ? "Time to check " + target + "’s camera roll together."
              : ""),
          photo: item.photo,
        });
      });
    });
    if (!entries.length) throw Error();
    slides = entries;
    element("standing").replaceChildren(buildLeaderboard(roster, people));
    element("rankToggle").hidden = false;
    element("poster").hidden = true;
    element("show").hidden = false;
    element("playback").hidden = false;
    show(0);
    controls();
  } catch {
    element("notice").textContent = "Reconnecting…";
  } finally {
    checking = false;
    pollTimer = setTimeout(checkPhase, 3500);
  }
}
function schedule() {
  clearTimeout(slideTimer);
  if (!paused && slides.length && element("standing").hidden)
    slideTimer = setTimeout(() => show(current + 1), 12000);
}
async function show(index) {
  clearTimeout(slideTimer);
  current = (index + slides.length) % slides.length;
  const slide = slides[current];
  element("guest").textContent = slide.name;
  for (const id of ["position", "task", "result", "answer"])
    element(id).textContent = slide[id];
  const copy = element("copy");
  element("media").hidden = !slide.photo;
  let size = 62;
  copy.style.fontSize = size + "px";
  while (copy.offsetHeight > 850 && size > 22) {
    size -= 2;
    copy.style.fontSize = size + "px";
  }
  const photo = element("photo");
  photo.hidden = true;
  photo.removeAttribute("src");
  if (slide.photo) {
    element("loading").textContent = "Loading photo…";
    try {
      const data = await read("/photos/" + slide.photo);
      if (slides[current] !== slide) return;
      if (!data?.startsWith("data:image/jpeg;base64,")) throw Error();
      photo.src = data;
      await photo.decode();
      if (slides[current] !== slide) return;
      element("loading").textContent = "";
      photo.hidden = false;
    } catch {
      if (slides[current] !== slide) return;
      element("loading").textContent = "Photo unavailable";
    }
  }
  schedule();
}
function toggle() {
  paused = !paused;
  element("pause").textContent = paused ? "Play" : "Pause";
  schedule();
}
function controls() {
  document.body.classList.remove("idle");
  clearTimeout(controlsTimer);
  controlsTimer = setTimeout(() => document.body.classList.add("idle"), 4000);
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    element("full").textContent = "Use browser full screen";
  }
}
document.addEventListener("fullscreenchange", () => {
  element("full").textContent = document.fullscreenElement
    ? "Exit full screen"
    : "Full screen";
});
element("rankToggle").onclick = () => {
  const board = element("standing");
  board.hidden = !board.hidden;
  element("rankToggle").textContent = board.hidden
    ? "Leaderboard"
    : "Back to reveal";
  element("playback").hidden = !board.hidden;
  if (!board.hidden) {
    const content = board.firstElementChild;
    let size = 42;
    content.style.fontSize = size + "px";
    while (content.offsetHeight > 890 && size > 12) {
      size--;
      content.style.fontSize = size + "px";
    }
  }
  schedule();
};
element("full").onclick = fullscreen;
element("previous").onclick = () => show(current - 1);
element("next").onclick = () => show(current + 1);
element("pause").onclick = toggle;
addEventListener("keydown", (e) => {
  controls();
  if (e.key === "f" || e.key === "F") fullscreen();
  if (
    !slides.length ||
    !element("standing").hidden ||
    (e.target === element("rankToggle") && e.key === " ")
  )
    return;
  if (e.key === "ArrowRight") show(current + 1);
  if (e.key === "ArrowLeft") show(current - 1);
  if (e.key === " " || e.key === "MediaPlayPause") {
    e.preventDefault();
    toggle();
  }
});
for (const event of ["pointermove", "pointerdown", "focusin"])
  addEventListener(event, controls);
addEventListener("hashchange", () => location.reload());
addEventListener("resize", fit);
fit();
controls();
if (/^[a-f0-9]{40}$/.test(party)) {
  poster();
  checkPhase();
  addEventListener("online", checkPhase);
  document.addEventListener("visibilitychange", async () => {
    if (!document.hidden) {
      checkPhase();
      try {
        await navigator.wakeLock?.request("screen");
      } catch {}
    }
  });
  navigator.wakeLock?.request("screen").catch(() => {});
} else {
  element("poster").hidden = true;
  element("notice").textContent = "Open the TV link for your party.";
}
