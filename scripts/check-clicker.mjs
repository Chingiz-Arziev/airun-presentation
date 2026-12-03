// Прогон всей презентации кликером: только PageDown / PageUp / F5 / B,
// как шлёт обычный презентер. Проверяет, что каждое нажатие ведёт ровно
// на шаг вперёд, демо запускается и листает реплики, F5 не перезагружает
// страницу, «чёрный экран» включается и снимается.
//   npm run build && node scripts/check-clicker.mjs
import { chromium } from "playwright-core";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const b = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  args: ["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
});
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href);
await p.waitForFunction(() => window.__ready === true);
await p.evaluate(() => (window.__marker = "не перезагружалась"));

const hash = () => p.evaluate(() => location.hash || "#1");
const press = async (key, wait = 900) => {
  await p.keyboard.press(key);
  await p.waitForTimeout(wait);
};
const fail = [];
const expect = (cond, what) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) fail.push(what);
};

// 1. Вперёд по всем шагам до демо
const seen = [await hash()];
const slides = await p.evaluate(() => window.__slides);
const DEMO = slides.findIndex((s) => s.id === "demo") + 1;
const LAST = slides.length;
for (let i = 0; i < 80 && !(await hash()).startsWith("#" + DEMO); i++) {
  await press("PageDown");
  seen.push(await hash());
}
console.log("шаги:", seen.join(" "));
expect(new Set(seen).size === seen.length, "каждое нажатие — новый шаг, без пропусков и повторов");
expect((await hash()) === "#" + DEMO, "дошли до демо (слайд " + DEMO + ")");

// 2. Демо: запуск диалога, следующая реплика
await press("PageDown", 4000);
const sub1 = await p.textContent(".sub-ky");
expect((await p.evaluate(() => window.__demo.playing)) && sub1.trim().length > 0, "диалог запустился с кликера");
await press("PageDown", 2500);
const sub2 = await p.textContent(".sub-ky");
expect(sub2 !== sub1 && (await hash()) === "#" + DEMO + ".1", "PageDown во время диалога — следующая реплика, слайд тот же");

// 3. Назад из демо останавливает звук
await press("PageUp", 800);
expect(!(await p.evaluate(() => window.__demo.playing)), "PageUp в демо останавливает диалог");

// 4. F5 не перезагружает страницу
await press("F5", 800);
expect((await p.evaluate(() => window.__marker)) === "не перезагружалась", "F5 (кнопка «старт» кликера) не перезагружает страницу");

// 5. Чёрный экран
await press("b", 800);
const blanked = await p.evaluate(() => document.body.classList.contains("blanked"));
await press("PageDown", 800);
const unblanked = !(await p.evaluate(() => document.body.classList.contains("blanked")));
expect(blanked && unblanked && (await hash()) === "#" + DEMO, "B затемняет, следующая кнопка возвращает экран и не листает");

// 6. Живой ввод открыт, а кликер листает дальше
await press("PageDown", 600); // снова шаг 1 демо
await p.keyboard.press("l");
await p.waitForTimeout(300);
await press("PageDown", 1200);
expect((await p.evaluate(() => document.querySelector(".live-input").hidden)), "PageDown из поля живого ввода закрывает его");

// 7. До финала и QR
for (let i = 0; i < 40 && (await hash()) !== "#" + LAST + ".1"; i++) await press("PageDown", 900);
expect((await hash()) === "#" + LAST + ".1", "дошли до QR-кода");

console.log(errors.length ? "Ошибки страницы:\n" + errors.join("\n") : "ошибок страницы нет");
console.log(fail.length ? `НЕ ПРОШЛО: ${fail.length}` : "ВСЁ ПРОШЛО");
process.exitCode = fail.length || errors.length ? 1 : 0;
await b.close();
