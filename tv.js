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
  const timeout = setTimeout(
    () => abort.abort(),
    path.startsWith("/videos/") ? 120000 : 10000,
  );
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
      element("clip").replaceChildren();
      element("details").replaceChildren();
      element("details").hidden = true;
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
      const tasks = [...(person.log || []), person.current].filter(Boolean);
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
          video: item.video,
        });
      });
    });
    if (!entries.length) throw Error();
    slides = entries;
    element("standing").replaceChildren(podium(roster, people));
    element("rankToggle").hidden = false;
    element("poster").hidden = true;
    current = 0;
    openBoard();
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
  element("media").hidden = !slide.photo && !slide.video;
  const clip = element("clip");
  clip.replaceChildren();
  element("loading").textContent = "";
  if (slide.video)
    clip.append(
      videoEvidence(slide.video, read, () => {
        if (!paused) toggle();
      }),
    );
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
      if (slides[current] !== slide || element("show").hidden) return;
      if (!data?.startsWith("data:image/jpeg;base64,")) throw Error();
      photo.src = data;
      await photo.decode();
      if (slides[current] !== slide || element("show").hidden) return;
      element("loading").textContent = "";
      photo.hidden = false;
    } catch {
      if (slides[current] !== slide || element("show").hidden) return;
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
function openBoard() {
  clearTimeout(slideTimer);
  element("clip").replaceChildren();
  element("show").hidden = true;
  element("details").hidden = true;
  element("details").replaceChildren();
  element("playback").hidden = true;
  element("standing").hidden = false;
  element("rankToggle").textContent = "Play reveal";
}

function podium(roster, people) {
  const scores = rankPlayers(roster, people);
  const board = document.createElement("div");
  board.className = "board";
  board.innerHTML =
    '<div class="date">NYE Chaos Party</div><h2>Leader<i>board</i></h2><div class="podium"></div><div class="rank-list"></div>';
  scores.forEach((player, i) => {
    const button = scoreButton(player, () =>
      openDetails(player, roster, button),
    );
    button.setAttribute(
      "aria-label",
      player.name + ", " + player.completed + " completed missions",
    );
    if (i >= 3) {
      board.querySelector(".rank-list").append(button);
      return;
    }
    button.className = "medal slot" + (i + 1);
    const portrait = document.createElement("div");
    portrait.className = "headshot";
    portrait.textContent = Array.from(player.name)[0];
    button.prepend(portrait);
    button.querySelector("b").textContent =
      player.completed + (player.completed === 1 ? " mission" : " missions");
    board.querySelector(".podium").append(button);
    read("/portraits/" + player.id)
      .then((data) => {
        if (!data?.image?.startsWith("data:image/jpeg;base64,")) return;
        const image = new Image();
        image.alt = "";
        image.onload = () => portrait.replaceChildren(image);
        image.src = data.image;
      })
      .catch(() => {});
  });
  return board;
}
let previousButton;
function openDetails(player, roster, button) {
  previousButton = button;
  const details = element("details");
  element("standing").hidden = true;
  element("rankToggle").textContent = "← Leaderboard";
  details.hidden = false;
  details.innerHTML =
    '<div class="date">Completed missions</div><h2></h2><div class="history" tabindex="0"></div>';
  details.querySelector("h2").textContent =
    player.name + " · " + player.completed;
  const history = details.querySelector(".history");
  if (!player.completed) history.textContent = "No completed missions.";
  for (const item of player.log || []) {
    const card = document.createElement("article");
    const target = roster[item.target].name;
    card.innerHTML = "<label></label><div></div>";
    card.querySelector("label").textContent = "Target · " + target;
    card.querySelector("div").textContent = item.text.replace(
      /\[target\]/gi,
      () => target,
    );
    if (item.answer || item.kind === "selfie") {
      const answer = document.createElement("p");
      answer.textContent =
        item.answer || "Check " + target + "’s camera roll together.";
      card.append(answer);
    }
    if (item.photo) {
      const photo = new Image();
      photo.alt = "Mission photo";
      card.append(photo);
      read("/photos/" + item.photo)
        .then((data) => {
          if (data?.startsWith("data:image/jpeg;base64,")) photo.src = data;
        })
        .catch(() => {
          photo.alt = "Photo unavailable";
        });
    }
    if (item.video) card.append(videoEvidence(item.video, read));
    history.append(card);
  }
  history.focus({ preventScroll: true });
}
function backToBoard() {
  openBoard();
  previousButton?.focus({ preventScroll: true });
}
element("rankToggle").onclick = () => {
  if (!element("details").hidden) return backToBoard();
  if (element("standing").hidden) return openBoard();
  element("standing").hidden = true;
  element("show").hidden = false;
  element("playback").hidden = false;
  element("rankToggle").textContent = "Leaderboard";
  paused = false;
  element("pause").textContent = "Pause";
  show(current);
};
element("full").onclick = fullscreen;
element("previous").onclick = () => show(current - 1);
element("next").onclick = () => show(current + 1);
element("pause").onclick = toggle;
addEventListener("keydown", (e) => {
  controls();
  if (e.target.tagName === "VIDEO") return;
  if (e.key === "f" || e.key === "F") fullscreen();
  if (!element("details").hidden) {
    if (e.key === "Escape" || e.key === "Backspace") backToBoard();
    return;
  }
  if (!element("standing").hidden && e.key.startsWith("Arrow")) {
    const buttons = [...element("standing").querySelectorAll("button")];
    // Second place is visually left of first place on the podium.
    if (buttons.length > 1) [buttons[0], buttons[1]] = [buttons[1], buttons[0]];
    const i = buttons.indexOf(document.activeElement);
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[
      e.key
    ];
    buttons[
      i < 0
        ? Math.min(1, buttons.length - 1)
        : Math.min(buttons.length - 1, Math.max(0, i + delta))
    ]?.focus();
    e.preventDefault();
    return;
  }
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
