function drawParty() {
  const canvas = document.querySelector("canvas");
  const tv = canvas.hasAttribute("data-tv");
  const w = tv ? 1920 : innerWidth,
    h = tv ? 1080 : innerHeight,
    d = tv ? 2 : Math.min(devicePixelRatio, 3);
  canvas.width = w * d;
  canvas.height = h * d;
  const ctx = canvas.getContext("2d");
  ctx.scale(d, d);
  let seed = 735;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function star(x, y, r) {
    glow(x, y, r * 2, "#fff0c488");
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        l = i % 2 ? r * 0.11 : r;
      ctx.lineTo(x + l * Math.cos(a), y + l * Math.sin(a));
    }
    ctx.fillStyle = "white";
    ctx.fill();
  }
  const r = tv ? 183 : Math.min(105, h * 0.107, w * 0.205),
    cx = tv ? 530 : w / 2,
    cy = r * 1.34;
  glow(cx, cy, r * 2.6, "#89704c88");
  for (let i = 0; i < (w * h) / 520; i++) {
    const x = random() * w,
      y = random() * h;
    if (tv && x > 1010 && x < 1840 && y > 790 && y < 970) continue;
    if (
      Math.abs(x - cx) < (tv ? 454 : Math.min(235, w * 0.42)) &&
      y > r * 2.3 &&
      y < h * 0.91
    )
      continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(random() * 6);
    ctx.globalAlpha = random() * 0.85 + 0.14;
    ctx.fillStyle = random() < 0.65 ? "#ffd384" : "#e9eef6";
    if (i % 16 === 0) ctx.fillRect(0, 0, 2 + random() * 3, 4 + random() * 10);
    else if (i % 27 === 0) star(0, 0, 3 + random() * 8);
    else {
      ctx.beginPath();
      ctx.arc(0, 0, random() * 1.45, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = "#bbb";
  ctx.fillRect(cx - 1, 0, 2, cy - r);
  ctx.fillRect(cx - 7, cy - r - 5, 14, 7);
  const point = (a, b) => {
    const x = r * Math.cos(a) * Math.sin(b),
      y = r * Math.sin(a);
    return [cx + x * 0.98 - y * 0.2, cy + x * 0.2 + y * 0.98];
  };
  for (let row = -12; row < 12; row++) {
    const a = (row * Math.PI) / 24;
    for (let j = -12; j < 12; j++) {
      const b = (j * Math.PI) / 24,
        s = Math.PI / 24;
      const [x, y] = point(a, b);
      const light =
        Math.sin(b * 5 + a) * Math.cos(a * 6) + Math.cos(a * 9 - b * 2) * 0.5;
      const v = Math.max(
        9,
        Math.min(100, 48 + light * 35 + (random() - 0.5) * 82),
      );
      ctx.beginPath();
      for (const p of [
        [a, b],
        [a + s, b],
        [a + s, b + s],
        [a, b + s],
      ])
        ctx.lineTo(...point(...p));
      ctx.closePath();
      ctx.fillStyle =
        "hsl(" +
        (x < cx - r * 0.45 || y > cy + r * 0.48 ? "39,49%," : "220,8%,") +
        v +
        "%)";
      ctx.fill();
      ctx.strokeStyle = "#100f13";
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }
  }
  for (const [x, y, size] of [
    [-0.65, -0.5, 0.32],
    [0.86, -0.25, 0.24],
    [0.38, 0.61, 0.3],
    [-0.85, 0.45, 0.14],
    [-0.1, -0.21, 0.09],
  ])
    star(cx + x * r, cy + y * r, r * size);
}
drawParty();
addEventListener("resize", drawParty);
