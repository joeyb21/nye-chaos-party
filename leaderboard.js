function buildLeaderboard(roster, people) {
  const scores = people
    .map((person) => ({
      name: roster[person.id].name,
      completed: person.log?.length || 0,
    }))
    .sort((a, b) => b.completed - a.completed || a.name.localeCompare(b.name));

  const board = document.createElement("div");
  board.className = "leaderboard";
  board.innerHTML =
    "<h2>Leaderboard</h2><label>Missions completed</label><ol></ol>";
  const list = board.querySelector("ol");
  let place = 0;
  scores.forEach(({ name, completed }, i) => {
    if (i === 0 || completed !== scores[i - 1].completed) place = i + 1;
    const row = document.createElement("li");
    row.innerHTML = "<strong></strong><span></span><b></b>";
    row.querySelector("strong").textContent = "#" + place;
    row.querySelector("span").textContent = name;
    row.querySelector("b").textContent = completed;
    if (place === 1 && completed > 0) row.className = "winner";
    list.append(row);
  });
  return board;
}
