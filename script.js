const form = document.getElementById("healthForm");
const resultEl = document.getElementById("result");
const liveValue = document.getElementById("liveValue");
const meter = document.querySelector(".meter");
const pin = document.getElementById("livePin");
const ids = ["age", "weight", "height"];
const LABEL = { low: "Low risk", medium: "Medium risk", high: "High risk" };
let map = null, layer = null;

function calcScore() {
  let score = 0;
  const age = parseInt(document.getElementById("age").value, 10);
  if (age > 50) score += 2;
  form.querySelectorAll("input[type=checkbox]:checked").forEach(c => { score += Number(c.dataset.w); });
  return score;
}
const levelOf = s => (s <= 3 ? "low" : s <= 6 ? "medium" : "high");

// Live preview in the side rail
function updateLive() {
  const touched = form.querySelector("input:checked") || document.getElementById("age").value;
  if (!touched) { liveValue.textContent = "Waiting for your answers"; delete meter.dataset.level; return; }
  const s = calcScore(), lvl = levelOf(s);
  liveValue.textContent = LABEL[lvl];
  meter.dataset.level = lvl;
  pin.style.left = ({ low: "16.5%", medium: "50%", high: "83.5%" })[lvl];
}
form.addEventListener("input", updateLive);

form.addEventListener("submit", e => {
  e.preventDefault();
  let ok = true;
  ids.forEach(id => {
    const el = document.getElementById(id);
    const bad = !el.value || !el.checkValidity();
    el.classList.toggle("bad", bad);
    if (bad && ok) { el.focus(); ok = false; }
  });
  if (!ok) return;

  const score = calcScore(), lvl = levelOf(score);
  const chest = form.querySelector("[value=chest]").checked;
  const w = +document.getElementById("weight").value, h = +document.getElementById("height").value / 100;
  const bmi = (w / (h * h)).toFixed(1);

  const advice = {
    low: ["Your answers point to a low level of concern.", "Rest, drink fluids, and keep an eye on how you feel.", "See a doctor if symptoms last more than a few days or get worse."],
    medium: ["Your answers suggest you should get this checked.", "Book a visit with a doctor or clinic within the next day or two.", "Go to a hospital sooner if symptoms get worse."],
    high: ["Your answers suggest you should be seen by a medical professional soon.", "Go to the nearest hospital or call your local emergency number.", "Don't drive yourself if you feel unwell."]
  }[lvl];

  resultEl.dataset.level = lvl;
  resultEl.classList.remove("hidden");
  resultEl.innerHTML = `
    <h2>${LABEL[lvl]}</h2>
    <p>${advice[0]}</p>
    <ul><li>${advice[1]}</li><li>${advice[2]}</li><li>Your BMI is ${bmi}.</li></ul>
    ${chest ? '<p class="alert">Chest pain can be serious. If it is sudden, severe, or spreads to your arm or jaw, get emergency help now.</p>' : ""}`;
  resultEl.focus({ preventScroll: true });
  resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });

  if (lvl === "high") showMap();
});

document.getElementById("findBtn").addEventListener("click", showMap);

function setStatus(msg, err) {
  const s = document.getElementById("mapStatus");
  s.textContent = msg; s.classList.toggle("err", !!err);
}
const dist = (a, b, c, d) => {
  const R = 6371, r = x => x * Math.PI / 180;
  const dLat = r(c - a), dLon = r(d - b);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const icon = cls => L.divIcon({ className: "", html: `<div class="pinicon ${cls}"></div>`, iconSize: [18, 18], iconAnchor: [9, 18] });

function showMap() {
  const section = document.getElementById("mapSection");
  section.classList.remove("hidden");
  setStatus("Finding your location…");
  section.scrollIntoView({ behavior: "smooth", block: "start" });

  if (!navigator.geolocation) return setStatus("Your browser doesn't support location. Search for hospitals in your maps app instead.", true);

  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const { latitude: lat, longitude: lon } = coords;
    if (map) map.remove();               // avoids "map already initialized" on repeat use
    map = L.map("map").setView([lat, lon], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(map);
    L.marker([lat, lon], { icon: icon("me") }).addTo(map).bindPopup("You are here");
    document.getElementById("hospitalList").innerHTML = "";
    setStatus("Searching for hospitals nearby…");

    const query = `[out:json];(node["amenity"="hospital"](around:3000,${lat},${lon});way["amenity"="hospital"](around:3000,${lat},${lon}););out center;`;
    fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: query })
      .then(r => r.json())
      .then(data => {
        const list = data.elements
          .map(el => ({ name: (el.tags && el.tags.name) || "Hospital", lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon }))
          .filter(h => h.lat && h.lon)
          .map(h => ({ ...h, km: dist(lat, lon, h.lat, h.lon) }))
          .sort((a, b) => a.km - b.km);

        if (!list.length) return setStatus("No hospitals found within 3 km. Try again from a different location or search in your maps app.", true);
        setStatus(`${list.length} found, nearest first.`);
        const ol = document.getElementById("hospitalList");
        list.forEach(h => {
          const m = L.marker([h.lat, h.lon], { icon: icon("") }).addTo(map).bindPopup(h.name);
          const li = document.createElement("li");
          li.innerHTML = `<strong></strong><span>${h.km.toFixed(1)} km</span>`;
          li.firstChild.textContent = h.name;
          li.onclick = () => { map.setView([h.lat, h.lon], 16); m.openPopup(); };
          ol.appendChild(li);
        });
      })
      .catch(() => setStatus("Couldn't load hospital data. Check your connection and try again.", true));
  }, () => setStatus("Location access is blocked. Allow location in your browser settings, then try again.", true));
}