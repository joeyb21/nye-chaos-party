function rankPlayers(roster, people) {
  const scores = people
    .map((person) => ({
      ...person,
      name: roster[person.id].name,
      completed: person.log?.length || 0,
    }))
    .sort(
      (a, b) =>
        b.completed - a.completed ||
        a.name.localeCompare(b.name, "en") ||
        a.id.localeCompare(b.id),
    );
  let place = 0;
  scores.forEach((player, i) => {
    if (!i || player.completed !== scores[i - 1].completed) place = i + 1;
    player.place = place;
  });
  return scores;
}

function scoreButton(player, select) {
  const button = document.createElement("button");
  button.innerHTML = "<strong></strong><span></span><b></b>";
  button.querySelector("strong").textContent = "#" + player.place;
  button.querySelector("span").textContent = player.name;
  button.querySelector("b").textContent = player.completed;
  button.onclick = () => select(player);
  return button;
}

function buildLeaderboard(roster, people, select) {
  const board = document.createElement("div");
  board.className = "leaderboard";
  board.innerHTML =
    "<h2>Leaderboard</h2><label>Missions completed</label><ol></ol>";
  const list = board.querySelector("ol");
  for (const player of rankPlayers(roster, people)) {
    const row = document.createElement("li");
    row.append(scoreButton(player, select));
    if (player.place === 1 && player.completed) row.className = "winner";
    list.append(row);
  }
  return board;
}
