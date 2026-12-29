async function encodeClip(file) {
  const mime =
    file.type.split(";")[0] ||
    { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" }[
      file.name.split(".").pop().toLowerCase()
    ];
  if (!["video/mp4", "video/quicktime", "video/webm"].includes(mime))
    throw Error("Choose an MP4, MOV or WebM video.");
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw Error("Choose a video up to 20 MB. Trim the clip and try again.");
  // Each chunk stays below the database string limit. All parts are committed together.
  const parts = [];
  const chunk = 3 * 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += chunk) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () =>
        reject(Error("Cannot read that clip. Select it again."));
      reader.readAsDataURL(file.slice(offset, offset + chunk));
    });
    parts.push(data);
  }
  return { mime, parts };
}

function videoEvidence(id, load, onOpen) {
  const box = document.createElement("div");
  const button = document.createElement("button");
  button.textContent = "▶ Play video";
  box.append(button);
  button.onclick = async () => {
    onOpen?.();
    button.disabled = true;
    button.textContent = "Loading video…";
    try {
      const { parts, mime } = await load("/videos/" + id);
      if (!box.isConnected) return;
      const bytes = parts.map((part) => {
        const decoded = atob(part);
        const chunk = new Uint8Array(decoded.length);
        for (let i = 0; i < decoded.length; i++) chunk[i] = decoded.charCodeAt(i);
        return chunk;
      });
      const blob = new Blob(bytes, { type: mime });
      const url = URL.createObjectURL(blob);
      const player = document.createElement("video");
      player.controls = true;
      player.playsInline = true;
      player.onerror = () => {
        const link = document.createElement("a");
        link.href = url;
        link.download =
          "mission." +
          {
            "video/mp4": "mp4",
            "video/webm": "webm",
            "video/quicktime": "mov",
          }[mime];
        link.textContent = "Open video on another device";
        box.replaceChildren(link);
      };
      player.src = url;
      box.replaceChildren(player);
      const cleanup = new MutationObserver(() => {
        if (box.isConnected) return;
        cleanup.disconnect();
        player.onerror = null;
        player.pause();
        player.removeAttribute("src");
        player.load();
        URL.revokeObjectURL(url);
      });
      cleanup.observe(document.body, { childList: true, subtree: true });
      player.play().catch(() => {});
    } catch {
      button.textContent = "Retry video";
      button.disabled = false;
    }
  };
  return box;
}
