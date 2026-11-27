"use strict";

const form = document.getElementById("secureForm");
const fileInput = document.getElementById("datei");
const fileError = document.getElementById("fileError");
const status = document.getElementById("status");
const MAX_FILE_SIZE = 5 * 1024 * 1024;

document.getElementById("testButton").addEventListener("click", () => {
  status.textContent = "Der Button funktioniert.";
});

const range = document.getElementById("bewertung");
const rangeValue = document.getElementById("rangeValue");
range.addEventListener("input", () => { rangeValue.textContent = range.value; });

async function validateFile(file) {
  fileError.textContent = "";
  if (!file) return true;

  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    fileError.textContent = "Datei ist leer oder größer als 5 MB.";
    return false;
  }

  const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());

  const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  const png = bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  const ok = (ext === ".pdf" && pdf) ||
    (ext === ".png" && png) ||
    ((ext === ".jpg" || ext === ".jpeg") && jpeg);

  if (!ok) fileError.textContent = "Dateityp nicht erlaubt oder Dateiendung passt nicht zum Inhalt.";
  return ok;
}

fileInput.addEventListener("change", async () => {
  if (!(await validateFile(fileInput.files[0]))) fileInput.value = "";
});

async function loadCsrf() {
  const response = await fetch("/api/csrf", { credentials: "same-origin" });
  if (!response.ok) throw new Error("CSRF-Token konnte nicht geladen werden.");
  const data = await response.json();
  document.getElementById("csrf").value = data.csrfToken;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = "";

  if (!form.reportValidity()) return;
  if (!(await validateFile(fileInput.files[0]))) return;

  try {
    const response = await fetch(form.action, {
      method: "POST",
      body: new FormData(form),
      credentials: "same-origin",
      headers: { "Accept": "application/json" }
    });

    const result = await response.json();

    if (!response.ok) {
      status.textContent = result.error || "Formular konnte nicht verarbeitet werden.";
      return;
    }

    status.textContent = "Formular erfolgreich übermittelt. Referenz: " + result.id;
    form.reset();
    rangeValue.textContent = range.value;
    fileError.textContent = "";
    await loadCsrf();
  } catch {
    status.textContent = "Server nicht erreichbar. Bitte später erneut versuchen.";
  }
});

form.addEventListener("reset", () => {
  setTimeout(() => {
    rangeValue.textContent = range.value;
    fileError.textContent = "";
    status.textContent = "";
  }, 0);
});

loadCsrf().catch(() => {
  status.textContent = "Sitzung konnte nicht initialisiert werden. Bitte Seite neu laden.";
});
